import * as cheerio from "cheerio";
import { classificarMateria, normalizar, tituloEtapaPosterior, tituloOportunidade } from "@/lib/ti";
import { classificarPrevisao, tituloPrevisao } from "@/lib/previsao";
import { prazoEsgotado, type Fonte, type OportunidadeColetada, type PeriodoColeta } from "./tipos";
import { descreverErro, esperar, nomeMunicipio } from "./util";

/**
 * Fonte: Diário Oficial dos Municípios do Paraná (AMP — Associação dos
 * Municípios do Paraná), plataforma SIGPub: https://www.diariomunicipal.com.br/amp/
 *
 * Não há API: usamos a busca avançada (GET simples, sem login) e a página de
 * cada matéria. O robots.txt do site permite tudo (verificado em nov/2026).
 * Mesmo assim, fazemos ~1 requisição por segundo e identificamos o projeto.
 *
 * Particularidades da busca (testadas em nov/2026):
 * - Espaço no campo texto = E; não existe OU. Por isso, uma consulta por termo.
 * - Há stemming até entre aspas ("programador" casa "programa"), então
 *   termos curtos como "programador" ficam de fora das consultas de texto.
 * - O filtro por título é o mais útil: "concurso" e "processo seletivo".
 * - 25 resultados por página; a navegação vai até a 2.000ª matéria.
 */

const BASE_URL = process.env.AMP_URL ?? "https://www.diariomunicipal.com.br/amp";
const POR_PAGINA = 25;
const MAX_PAGINAS = 20;
const PAUSA_MS = 1100;
const TIMEOUT_MS = 30_000;
const USER_AGENT = "buscador-editais/0.1 (projeto academico; coleta 1x por dia)";

/**
 * Consultas: termos de cargo (TI, biologia, eng. ambiental, meio ambiente) no texto + filtros por título.
 * As de cargo vêm primeiro: se o prazo acabar, as matérias mais promissoras já foram lidas.
 * ("sanitarista" fica de fora: o stemming casaria "vigilância sanitária" etc.; o filtro por título cobre.)
 */
export const CONSULTAS_AMP: ReadonlyArray<{ titulo?: string; texto?: string; previsao?: boolean }> = [
  { texto: '"técnico em informática"' },
  { texto: '"técnico de informática"' },
  { texto: '"analista de sistemas"' },
  { texto: '"analista de ti"' },
  { texto: '"tecnologia da informação"' },
  { texto: '"biólogo"' },
  { texto: '"engenheiro ambiental"' },
  { texto: '"engenharia ambiental"' },
  { texto: '"analista ambiental"' },
  { texto: '"fiscal ambiental"' },
  { texto: '"técnico em meio ambiente"' },
  { texto: '"gestor ambiental"' },
  // Concursos previstos (qualquer cargo): contratação da banca, comissão, autorização.
  // (Não pulam títulos de "extrato"/"homologação": num contrato da banca, são justamente o sinal.)
  { texto: '"realização de concurso público"', previsao: true },
  { texto: '"comissão organizadora"', previsao: true },
  { titulo: "concurso" },
  { titulo: "processo seletivo" },
  { titulo: "teste seletivo" },
];

export function montarUrlBusca(
  consulta: { titulo?: string; texto?: string },
  periodo: PeriodoColeta,
  pagina: number,
): string {
  const p = new URLSearchParams();
  if (consulta.texto) p.set("busca_avancada[texto]", consulta.texto);
  if (consulta.titulo) p.set("busca_avancada[titulo]", consulta.titulo);
  p.set("busca_avancada[dataInicio]", periodo.desde);
  p.set("busca_avancada[dataFim]", periodo.ate);
  p.set("busca_avancada[ordenacao]", "recente");
  p.set("busca_avancada[pagina]", String(pagina));
  return `${BASE_URL}/pesquisar?${p.toString()}`;
}

export interface ResultadoBuscaAmp {
  codigo: string;
  titulo: string;
  entidade: string;
  /** AAAA-MM-DD */
  data: string;
}

/** "19/11/2026" → "2026-11-19" */
function dataIso(br: string): string {
  const m = br.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : br;
}

const limpar = (s: string) => s.replace(/\s+/g, " ").trim();

/** Extrai os cards de resultado da página de busca. */
export function lerPaginaBusca(html: string): ResultadoBuscaAmp[] {
  const $ = cheerio.load(html);
  const itens: ResultadoBuscaAmp[] = [];
  $("li.materia-card").each((_, el) => {
    const card = $(el);
    const link = card.find(".materia-card__titulo a").attr("href") ?? "";
    const codigo =
      limpar(card.find(".materia-card__dados code").first().text()) || (link.match(/materia\/([A-Za-z0-9]+)/)?.[1] ?? "");
    if (!codigo) return;
    let data = "";
    card.find(".materia-card__dados div").each((_, d) => {
      if (/circula/i.test($(d).find("dt").text())) data = dataIso(limpar($(d).find("dd").text()));
    });
    itens.push({
      codigo,
      titulo: limpar(card.find(".materia-card__titulo").text()),
      entidade: limpar(card.find(".materia-card__entidade").text()),
      data,
    });
  });
  return itens;
}

/** Extrai o texto da matéria (div#materia). */
export function lerMateria(html: string): string {
  const $ = cheerio.load(html);
  const corpo = $("#materia");
  corpo.find("script, style").remove();
  // .text() cola o texto de blocos vizinhos ("FINANÇAS" + "EDITAL" → "FINANÇASEDITAL").
  $("br").replaceWith(" ");
  $("p, div, li, tr, td, th, h1, h2, h3, h4, h5, h6, table, section, header").each((_, el) => {
    $(el).prepend(" ").append(" ");
  });
  return limpar((corpo.length ? corpo : $("body")).text());
}

/**
 * Junta título e texto para classificar. A matéria quase sempre já repete o
 * título no começo; nesse caso não o duplica (o trecho exibido ficaria repetido).
 */
export function comTitulo(titulo: string, texto: string): string {
  const inicio = normalizar(texto.slice(0, 600));
  return inicio.includes(normalizar(titulo)) ? texto : `${titulo}. ${texto}`;
}

/** "Prefeitura Municipal de Terra Roxa" / "Município de Chopinzinho" → nome do município */
export function municipioDaEntidade(entidade: string): string | null {
  const m = entidade.match(/^(?:(?:prefeitura|c[âa]mara)\s+municipal|munic[íi]pio)\s+d[eo]\s+(.+)$/i);
  return m ? nomeMunicipio(m[1]) : null;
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
  throw new Error(`AMP: ${descreverErro(ultimoErro)} — URL: ${url}`);
}

export const amp: Fonte = {
  nome: "amp",
  async coletar(periodo, opcoes = {}) {
    const doFetch = opcoes.fetch ?? fetch;
    const pausa = opcoes.fetch ? 0 : PAUSA_MS;
    const avisos: string[] = [];
    let interrompida = false;

    // 1) Junta os códigos de matéria de todas as consultas.
    const candidatos = new Map<string, ResultadoBuscaAmp>();
    let consultasOk = 0;
    consultas: for (const consulta of CONSULTAS_AMP) {
      for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
        if (prazoEsgotado(opcoes)) {
          interrompida = true;
          break consultas;
        }
        let itens: ResultadoBuscaAmp[];
        try {
          itens = lerPaginaBusca(await buscarHtml(montarUrlBusca(consulta, periodo, pagina), doFetch, pausa > 0));
        } catch (e) {
          // Uma consulta com erro não descarta as outras.
          avisos.push(descreverErro(e));
          continue consultas;
        } finally {
          await esperar(pausa);
        }
        if (pagina === 1) consultasOk++;
        for (const i of itens) {
          // Nomeação/convocação/resultado: nem baixa a matéria (economiza a maior parte das requisições).
          if (!consulta.previsao && tituloEtapaPosterior(i.titulo)) continue;
          if (!candidatos.has(i.codigo)) candidatos.set(i.codigo, i);
        }
        if (itens.length < POR_PAGINA) break;
      }
    }
    if (consultasOk === 0 && avisos.length > 0) throw new Error(avisos[0]);

    // 2) Lê cada matéria e aplica o mesmo filtro do texto completo.
    const resultado: OportunidadeColetada[] = [];
    let falhas = 0;
    for (const c of candidatos.values()) {
      if (prazoEsgotado(opcoes)) {
        interrompida = true;
        break;
      }
      const url = `${BASE_URL}/materia/${c.codigo}`;
      let texto: string;
      try {
        texto = lerMateria(await buscarHtml(url, doFetch, pausa > 0));
      } catch {
        falhas++;
        continue; // uma matéria com erro não derruba a coleta
      } finally {
        await esperar(pausa);
      }
      const completo = comTitulo(c.titulo, texto);
      const municipio = municipioDaEntidade(c.entidade);
      const local = municipio ? `em ${municipio}` : `— ${c.entidade}`;
      const dataPublicacao = /^\d{4}-\d{2}-\d{2}$/.test(c.data) ? c.data : periodo.ate;
      const r = classificarMateria(completo);
      if (!r) {
        // Não é edital aberto: pode ser um concurso PREVISTO (qualquer cargo).
        const p = classificarPrevisao(completo);
        if (p) {
          resultado.push({
            fonte: "amp",
            idExterno: c.codigo,
            titulo: tituloPrevisao(p.tipo, local),
            tipo: p.tipo,
            orgao: c.entidade || null,
            municipio,
            uf: "PR",
            codigoIbge: null,
            dataPublicacao,
            url,
            trecho: p.trecho,
            termosTi: [],
            sinal: p.sinal,
          });
        }
        continue;
      }
      resultado.push({
        fonte: "amp",
        idExterno: c.codigo,
        titulo: tituloOportunidade(r.tipo, r.termosTi, local),
        tipo: r.tipo,
        orgao: c.entidade || null,
        municipio,
        uf: "PR", // a AMP é o diário dos municípios do Paraná
        codigoIbge: null,
        // Sem data de circulação no card: usa o fim do período (melhor que falhar ao gravar).
        dataPublicacao,
        url,
        trecho: r.trecho,
        termosTi: r.termosTi,
      });
    }
    if (falhas > 0) avisos.push(`${falhas} matéria(s) não puderam ser baixadas`);
    return { itens: resultado, avisos, interrompida };
  },
};
