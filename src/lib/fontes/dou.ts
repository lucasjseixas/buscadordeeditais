import * as cheerio from "cheerio";
import { classificarMateria, normalizar, tituloEtapaPosterior, tituloOportunidade } from "@/lib/ti";
import { classificarPrevisao, tituloPrevisao } from "@/lib/previsao";
import type { Uf } from "@/lib/uf";
import { prazoEsgotado, type Fonte, type OportunidadeColetada, type PeriodoColeta } from "./tipos";
import { descreverErro, esperar } from "./util";
import { comTitulo } from "./amp";

/**
 * Fonte: Diário Oficial da União, Seção 3 (https://www.in.gov.br/consulta).
 * É onde universidades e institutos federais publicam os próprios concursos
 * (docente, técnico-administrativo) e processos seletivos (professor substituto),
 * em geral sem contratar banca, por isso não aparecem no PNCP.
 *
 * Não há API pública aberta (o INLABS exige cadastro). Usamos a busca do portal
 * (GET simples, sem login). Particularidades (testadas em nov/2026):
 * - Os resultados vêm num <script id="..._BuscaDouPortlet_params"> com JSON
 *   ({ jsonArray: [...] }); o total de páginas fica no JS da página (totalPages).
 * - Termo entre aspas = frase exata. Sem aspas, as palavras viram OU.
 * - orgPrin filtra o órgão de primeiro nível ("Ministério da Educação").
 * - Paginação: currentPage, newPage e o score/classPK/displayDateSortable do
 *   último item da página atual.
 * - Texto completo: https://www.in.gov.br/web/dou/-/<urlTitle>, div.texto-dou.
 *
 * Só ficam as instituições de PR e SP (ver INSTITUICOES_UF), e só elas têm a
 * matéria baixada; o resto do país é descartado pela hierarquia do órgão.
 */

const BASE_URL = process.env.DOU_URL ?? "https://www.in.gov.br";
const POR_PAGINA = 50;
const MAX_PAGINAS = 20;
const PAUSA_MS = 1500;
const TIMEOUT_MS = 30_000;
const USER_AGENT = "buscador-editais/0.1 (projeto academico; coleta 1x por dia)";
const ORGAO = "Ministério da Educação";

export const CONSULTAS_DOU: readonly string[] = ['"concurso público"', '"processo seletivo"'];

/**
 * Instituições federais de ensino por UF, pelo nome normalizado na hierarquia.
 * A UFFS (SC/PR/RS) fica de fora: o nome não diz o estado do campus.
 */
const INSTITUICOES_UF: ReadonlyArray<[RegExp, Uf]> = [
  [/universidade tecnologica federal do parana/, "PR"],
  [/universidade federal do parana/, "PR"],
  [/universidade federal da integracao latino-americana/, "PR"],
  [/instituto federal de educacao, ciencia e tecnologia do parana/, "PR"],
  [/universidade federal de sao paulo/, "SP"],
  [/universidade federal de sao carlos/, "SP"],
  [/universidade federal do abc/, "SP"],
  [/instituto federal de educacao, ciencia e tecnologia de sao paulo/, "SP"],
];

export interface ItemBuscaDou {
  classPK: string;
  urlTitle: string;
  title: string;
  /** "23/11/2026" */
  pubDate: string;
  hierarchyStr?: string;
  hierarchyList?: string[];
  score?: number;
  displayDateSortable?: string;
}

export interface PaginaBuscaDou {
  itens: ItemBuscaDou[];
  totalPaginas: number;
}

/** "AAAA-MM-DD" → "DD-MM-AAAA" (formato do campo publishFrom/publishTo). */
const dataBusca = (iso: string) => iso.split("-").reverse().join("-");

/** "23/11/2026" → "2026-11-23" */
function dataIso(br: string): string {
  const m = br.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : br;
}

const limpar = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

export function montarUrlBusca(
  q: string,
  periodo: PeriodoColeta,
  pagina = 1,
  ultimo?: ItemBuscaDou,
): string {
  const p = new URLSearchParams({
    q,
    s: "do3",
    exactDate: "personalizado",
    publishFrom: dataBusca(periodo.desde),
    publishTo: dataBusca(periodo.ate),
    sortType: "0",
    delta: String(POR_PAGINA),
    orgPrin: ORGAO,
  });
  if (pagina > 1 && ultimo) {
    p.set("currentPage", String(pagina - 1));
    p.set("newPage", String(pagina));
    p.set("score", String(ultimo.score ?? 0));
    p.set("id", ultimo.classPK);
    p.set("displayDate", ultimo.displayDateSortable ?? "");
  }
  return `${BASE_URL}/consulta/-/buscar/dou?${p.toString()}`;
}

export function lerPaginaBusca(html: string): PaginaBuscaDou {
  const m = html.match(/BuscaDouPortlet_params"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("DOU: página de busca sem o bloco de resultados (layout mudou?)");
  const dados = JSON.parse(m[1]) as { jsonArray?: ItemBuscaDou[] };
  const total = html.match(/totalPages\s*:\s*(\d+)/);
  return { itens: dados.jsonArray ?? [], totalPaginas: total ? Number(total[1]) : 1 };
}

/** UF da instituição (PR/SP) pela hierarquia do órgão; fora delas → null. */
export function ufDaInstituicao(hierarquia: string): Uf | null {
  const h = normalizar(hierarquia);
  return INSTITUICOES_UF.find(([re]) => re.test(h))?.[1] ?? null;
}

/** "Ministério da Educação/Universidade Federal do Paraná/Pró-Reitoria…" → "Universidade Federal do Paraná" */
export function instituicao(item: ItemBuscaDou): string | null {
  const lista = item.hierarchyList ?? item.hierarchyStr?.split("/") ?? [];
  return lista[1]?.trim() || lista[0]?.trim() || null;
}

/** Texto do ato (div.texto-dou). */
export function lerMateria(html: string): string {
  const $ = cheerio.load(html);
  const corpo = $(".texto-dou");
  corpo.find("script, style").remove();
  $("br").replaceWith(" ");
  $("p, div, li, tr, td, th, table").each((_, el) => {
    $(el).prepend(" ").append(" ");
  });
  return limpar((corpo.length ? corpo : $("body")).text());
}

async function buscarHtml(url: string, doFetch: typeof fetch, comPausa: boolean): Promise<string> {
  let ultimoErro: unknown;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const resp = await doFetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (resp.ok) return await resp.text();
      throw new Error(`HTTP ${resp.status}`);
    } catch (e) {
      ultimoErro = e;
      if (tentativa < 3 && comPausa) await esperar(2000 * tentativa);
    }
  }
  throw new Error(`DOU: ${descreverErro(ultimoErro)} — URL: ${url}`);
}

export const dou: Fonte = {
  nome: "dou",
  async coletar(periodo, opcoes = {}) {
    const doFetch = opcoes.fetch ?? fetch;
    const pausa = opcoes.fetch ? 0 : PAUSA_MS;
    const avisos: string[] = [];
    let interrompida = false;

    // 1) Atos do MEC no período, só das instituições de PR/SP.
    const candidatos = new Map<string, ItemBuscaDou & { uf: Uf }>();
    let consultasOk = 0;
    consultas: for (const q of CONSULTAS_DOU) {
      let ultimo: ItemBuscaDou | undefined;
      for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
        if (prazoEsgotado(opcoes)) {
          interrompida = true;
          break consultas;
        }
        let res: PaginaBuscaDou;
        try {
          res = lerPaginaBusca(await buscarHtml(montarUrlBusca(q, periodo, pagina, ultimo), doFetch, pausa > 0));
        } catch (e) {
          avisos.push(descreverErro(e));
          continue consultas;
        } finally {
          await esperar(pausa);
        }
        if (pagina === 1) consultasOk++;
        for (const i of res.itens) {
          const uf = ufDaInstituicao(i.hierarchyStr ?? (i.hierarchyList ?? []).join("/"));
          if (!uf || !i.urlTitle) continue;
          if (tituloEtapaPosterior(limpar(i.title))) continue; // resultado, nomeação, homologação…
          if (!candidatos.has(i.classPK)) candidatos.set(i.classPK, { ...i, uf });
        }
        if (res.itens.length === 0 || pagina >= res.totalPaginas) break;
        ultimo = res.itens[res.itens.length - 1];
        if (pagina === MAX_PAGINAS) avisos.push(`consulta ${q}: limite de ${MAX_PAGINAS} páginas atingido`);
      }
    }
    if (consultasOk === 0 && avisos.length > 0) throw new Error(avisos[0]);

    // 2) Lê cada ato e aplica o mesmo filtro das outras fontes.
    const resultado: OportunidadeColetada[] = [];
    let falhas = 0;
    for (const c of candidatos.values()) {
      if (prazoEsgotado(opcoes)) {
        interrompida = true;
        break;
      }
      const url = `${BASE_URL}/web/dou/-/${c.urlTitle}`;
      let texto: string;
      try {
        texto = lerMateria(await buscarHtml(url, doFetch, pausa > 0));
      } catch {
        falhas++;
        continue;
      } finally {
        await esperar(pausa);
      }
      const titulo = limpar(c.title);
      const completo = comTitulo(titulo, texto);
      const orgao = instituicao(c);
      const local = orgao ? `— ${orgao}` : "";
      const dataPublicacao = /^\d{4}-\d{2}-\d{2}$/.test(dataIso(c.pubDate)) ? dataIso(c.pubDate) : periodo.ate;
      const base = { fonte: "dou", idExterno: c.classPK, orgao, municipio: null, uf: c.uf, codigoIbge: null, dataPublicacao, url };
      const r = classificarMateria(completo);
      if (r) {
        resultado.push({
          ...base,
          titulo: tituloOportunidade(r.tipo, r.termosTi, local),
          tipo: r.tipo,
          trecho: r.trecho,
          termosTi: r.termosTi,
        });
        continue;
      }
      const p = classificarPrevisao(completo);
      if (p) {
        resultado.push({ ...base, titulo: tituloPrevisao(p.tipo, local), tipo: p.tipo, trecho: p.trecho, termosTi: [], sinal: p.sinal });
      }
    }
    if (falhas > 0) avisos.push(`${falhas} ato(s) não puderam ser baixados`);
    return { itens: resultado, avisos, interrompida };
  },
};
