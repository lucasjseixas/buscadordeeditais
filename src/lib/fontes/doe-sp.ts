import * as cheerio from "cheerio";
import { classificarMateria, tituloEtapaPosterior, tituloOportunidade } from "@/lib/ti";
import { classificarPrevisao, tituloPrevisao } from "@/lib/previsao";
import { prazoEsgotado, type Fonte, type OportunidadeColetada } from "./tipos";
import { descreverErro, esperar, nomeMunicipio } from "./util";
import { comTitulo } from "./amp";

/**
 * Fonte: Diário Oficial do Estado de São Paulo (https://doe.sp.gov.br).
 * Pega órgãos estaduais e, principalmente, as universidades estaduais
 * (USP, UNESP, Unicamp), que publicam ali os próprios concursos.
 *
 * API JSON usada pelo próprio site (sem login; testada em nov/2026):
 * - Busca: GET {API}/v2/advanced-search/publications?Terms[0]=…&Terms[1]=…&FromDate=AAAA-MM-DD&ToDate=…&PageNumber=1&PageSize=100
 *   Vários Terms = OU. Cada item traz id, title, slug, date e hierarchy.
 * - Ato completo: GET {API}/v2/publications/{id} → { content (HTML), secondLevelSectionName (órgão), … }
 * - Página pública: https://doe.sp.gov.br/{slug}
 * O caderno de municípios fica de fora (já coberto pelo Querido Diário).
 */

const API_URL = process.env.DOE_SP_API_URL ?? "https://do-api-web-search.doe.sp.gov.br";
const SITE_URL = "https://doe.sp.gov.br";
const POR_PAGINA = 100;
const MAX_PAGINAS = 10;
const PAUSA_MS = 700;
const TIMEOUT_MS = 30_000;
const USER_AGENT = "buscador-editais/0.1 (projeto academico; coleta 1x por dia)";

export const TERMOS_DOE_SP: readonly string[] = ["concurso público", "processo seletivo"];

/**
 * Títulos que não são vaga de emprego, mas citam "processo seletivo" (seleção de
 * pós-graduação, bolsa, monitoria, compras de fundação) ou são etapas que o
 * filtro de etapa posterior não pega (casos USP/Santa Casa de Franca, nov/2026).
 */
export const TITULO_NAO_VAGA =
  /p[óo]s-gradua|mestrado|doutorado|resid[êe]ncia|monitoria|bolsa|regulamento de compras|habilitad|prova pr[áa]tica|aluno especial/i;

export interface ItemBuscaSp {
  id: string;
  title: string;
  slug: string;
  /** "2026-11-23T01:03:44.12" */
  date: string;
  hierarchy?: string;
}

interface RespostaBuscaSp {
  items?: ItemBuscaSp[];
  totalPages?: number;
  hasNextPage?: boolean;
}

interface PublicacaoSp {
  id: string;
  title?: string;
  date?: string;
  content?: string;
  secondLevelSectionName?: string;
}

export function montarUrlBusca(periodo: { desde: string; ate: string }, pagina: number): string {
  const p = new URLSearchParams();
  TERMOS_DOE_SP.forEach((t, i) => p.set(`Terms[${i}]`, t));
  p.set("FromDate", periodo.desde);
  p.set("ToDate", periodo.ate);
  p.set("PageNumber", String(pagina));
  p.set("PageSize", String(POR_PAGINA));
  return `${API_URL}/v2/advanced-search/publications?${p.toString()}`;
}

/** Texto do HTML do ato. */
export function textoDoConteudo(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, head").remove();
  $("br").replaceWith(" ");
  $("p, div, li, tr, td, th, table, h1, h2, h3, h4").each((_, el) => {
    $(el).prepend(" ").append(" ");
  });
  return $("body").text().replace(/\s+/g, " ").trim();
}

/** Órgão a partir da hierarquia "Executivo > Atos … > Universidade Estadual Paulista > …". */
export function orgaoDaHierarquia(h: string | undefined): string | null {
  return h?.split(">").map((s) => s.trim())[2] || null;
}

/**
 * Cabeçalho de cada ato nas compilações do Centro Paula Souza:
 * "ETEC RUBENS DE FARIA E SOUZA - SOROCABA PROCESSO SELETIVO SIMPLIFICADO PARA…".
 */
const RE_CABECALHO_ESCOLA =
  /(ESCOLA TÉCNICA ESTADUAL|FACULDADE DE TECNOLOGIA|ETEC|FATEC)\b[^\n]{2,120}?\s[–-]\s+([A-ZÀ-Úa-zà-ú'. ]{2,40}?)\s+(?=PROCESSO SELETIVO|CONCURSO PÚBLICO)/g;

export interface AtoSp {
  texto: string;
  /** Escola (Etec/Fatec) do cabeçalho, quando o ato vem de uma compilação. */
  escola: string | null;
  municipio: string | null;
}

/**
 * O Centro Paula Souza publica no DOE-SP "Editais Diversos"/"Concurso Nº xx.01"
 * que juntam dezenas (às vezes centenas) de atos de escolas diferentes:
 * designação de banca, recursos, resultados e algumas aberturas (dez/2026, até
 * 2 MB de texto). Classificar o pacote inteiro como um ato só deixava passar
 * qualquer resultado que viesse junto de uma abertura. Aqui cada ato vira um
 * pedaço próprio; um texto sem cabeçalhos repetidos volta inteiro.
 */
export function separarAtos(texto: string): AtoSp[] {
  const cabecalhos = [...texto.matchAll(RE_CABECALHO_ESCOLA)];
  if (cabecalhos.length < 2) return [{ texto, escola: null, municipio: null }];
  return cabecalhos.map((m, i) => {
    const fim = i + 1 < cabecalhos.length ? cabecalhos[i + 1].index! : texto.length;
    const cidade = m[2].trim();
    return {
      texto: texto.slice(m.index!, fim).trim(),
      escola: m[0].slice(0, m[0].lastIndexOf(cidade)).replace(/\s[–-]\s*$/, "").trim(),
      municipio: nomeMunicipio(cidade),
    };
  });
}

async function buscarJson<T>(url: string, doFetch: typeof fetch, comPausa: boolean): Promise<T> {
  let ultimoErro: unknown;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const resp = await doFetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (resp.ok) return (await resp.json()) as T;
      throw new Error(`HTTP ${resp.status}`);
    } catch (e) {
      ultimoErro = e;
      if (tentativa < 3 && comPausa) await esperar(2000 * tentativa);
    }
  }
  throw new Error(`DOE-SP: ${descreverErro(ultimoErro)} — URL: ${url}`);
}

export const doeSp: Fonte = {
  nome: "doe-sp",
  async coletar(periodo, opcoes = {}) {
    const doFetch = opcoes.fetch ?? fetch;
    const pausa = opcoes.fetch ? 0 : PAUSA_MS;
    const avisos: string[] = [];
    let interrompida = false;

    // 1) Lista os atos com concurso/processo seletivo no período.
    const candidatos = new Map<string, ItemBuscaSp>();
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
      if (prazoEsgotado(opcoes)) {
        interrompida = true;
        break;
      }
      let r: RespostaBuscaSp;
      try {
        r = await buscarJson<RespostaBuscaSp>(montarUrlBusca(periodo, pagina), doFetch, pausa > 0);
      } catch (e) {
        if (pagina === 1) throw e; // a busca nem respondeu: falha da fonte
        avisos.push(descreverErro(e));
        break;
      } finally {
        await esperar(pausa);
      }
      for (const i of r.items ?? []) {
        if (!i.id || tituloEtapaPosterior(i.title) || TITULO_NAO_VAGA.test(i.title)) continue; // resultado, convocação, homologação…
        candidatos.set(i.id, i);
      }
      if (!r.hasNextPage) break;
      if (pagina === MAX_PAGINAS) avisos.push(`limite de ${MAX_PAGINAS} páginas atingido, resultados truncados`);
    }

    // 2) Lê cada ato e classifica.
    const resultado: OportunidadeColetada[] = [];
    let falhas = 0;
    for (const c of candidatos.values()) {
      if (prazoEsgotado(opcoes)) {
        interrompida = true;
        break;
      }
      let pub: PublicacaoSp;
      try {
        pub = await buscarJson<PublicacaoSp>(`${API_URL}/v2/publications/${c.id}`, doFetch, pausa > 0);
      } catch {
        falhas++;
        continue;
      } finally {
        await esperar(pausa);
      }
      const completo = comTitulo(c.title, textoDoConteudo(pub.content ?? ""));
      const orgaoAto = pub.secondLevelSectionName?.trim() || orgaoDaHierarquia(c.hierarchy);
      const data = (pub.date ?? c.date).slice(0, 10);
      const atos = separarAtos(completo);
      atos.forEach((ato, i) => {
        const orgao = ato.escola ?? orgaoAto;
        const local = ato.municipio ? `em ${ato.municipio}` : orgao ? `— ${orgao}` : "";
        const base = {
          fonte: "doe-sp",
          // Ato único mantém o id da publicação (compatível com o que já foi salvo).
          idExterno: atos.length === 1 ? c.id : `${c.id}#${i + 1}`,
          orgao,
          municipio: ato.municipio,
          uf: "SP" as const,
          codigoIbge: null,
          dataPublicacao: /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : periodo.ate,
          url: `${SITE_URL}/${c.slug}`,
        };
        const r = classificarMateria(ato.texto);
        if (r) {
          resultado.push({ ...base, titulo: tituloOportunidade(r.tipo, r.termosTi, local), tipo: r.tipo, trecho: r.trecho, termosTi: r.termosTi });
          return;
        }
        const p = classificarPrevisao(ato.texto);
        if (p) {
          resultado.push({ ...base, titulo: tituloPrevisao(p.tipo, local), tipo: p.tipo, trecho: p.trecho, termosTi: [], sinal: p.sinal });
        }
      });
    }
    if (falhas > 0) avisos.push(`${falhas} ato(s) não puderam ser baixados`);
    return { itens: resultado, avisos, interrompida };
  },
};
