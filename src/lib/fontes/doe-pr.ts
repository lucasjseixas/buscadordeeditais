import { classificarDocumento, tituloOportunidade } from "@/lib/ti";
import { classificarPrevisao, tituloPrevisao } from "@/lib/previsao";
import { NOMES_UF, PREPOSICAO_UF, type Uf } from "@/lib/uf";
import { prazoEsgotado, type Fonte, type OportunidadeColetada, type PeriodoColeta } from "./tipos";
import { descreverErro, esperar, nomeMunicipio } from "./util";

/**
 * Diários Oficiais estaduais na plataforma "Diário Oficial / Home" (mesmo
 * fornecedor): DIOE-PR (https://www.dioe.pr.gov.br) e DIO-ES
 * (https://ioes.dio.es.gov.br). Pegam órgãos estaduais, as universidades
 * estaduais do PR (UEL, UEM, UEPG, Unioeste, Unicentro, UENP, Unespar) e, no
 * ES, também o caderno "Diário Oficial dos Municípios Capixabas".
 *
 * A busca do site é um Elasticsearch exposto em JSON (sem login; testado em nov e dez/2026):
 *   GET /busca/busca/buscar/query/{página, a partir de 0}/di:AAAA-MM-DD/df:AAAA-MM-DD/?1=1&q=…
 * Cada resultado é uma PÁGINA do diário em PDF, com o texto inteiro em
 * _source.conteudo (não precisa baixar nada além da busca). 10 por página.
 * Termo entre aspas = frase exata.
 * PDF da página: /portal/edicoes/download/{diario_id}/{pagina}
 *
 * O índice do PR atrasa uns 5 dias em relação à publicação, então a coleta
 * sempre olha pelo menos DIAS_ATRASO dias para trás (o upsert evita duplicar).
 * O do ES estava em dia (dez/2026); usa a mesma janela por segurança.
 */

const POR_PAGINA = 10;
const MAX_PAGINAS = 30;
const PAUSA_MS = 1000;
const TIMEOUT_MS = 30_000;
const DIAS_ATRASO = 10;
const USER_AGENT = "buscador-editais/0.1 (projeto academico; coleta 1x por dia)";

const BASE_PR = process.env.DOE_PR_URL ?? "https://www.dioe.pr.gov.br";
const BASE_ES = process.env.DOE_ES_URL ?? "https://ioes.dio.es.gov.br";

export const CONSULTAS_DOE_PR: readonly string[] = ['"concurso público"', '"processo seletivo"', '"teste seletivo"'];

export interface PaginaDiarioPr {
  _id: string;
  _source: { conteudo?: string; data?: string; pagina?: number; diario_id?: number };
}

interface RespostaPr {
  hits?: { total?: number; hits?: PaginaDiarioPr[] };
}

interface ConfigDiario {
  nome: string;
  uf: Uf;
  baseUrl: string;
}

/** Garante que o período cubra o atraso do índice. */
export function periodoComAtraso(periodo: PeriodoColeta, agora = new Date()): PeriodoColeta {
  const minimo = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(agora.getTime() - DIAS_ATRASO * 86_400_000),
  );
  return { desde: periodo.desde < minimo ? periodo.desde : minimo, ate: periodo.ate };
}

export function montarUrlBusca(q: string, periodo: PeriodoColeta, pagina: number, baseUrl = BASE_PR): string {
  return `${baseUrl}/busca/busca/buscar/query/${pagina}/di:${periodo.desde}/df:${periodo.ate}/?1=1&q=${encodeURIComponent(q)}`;
}

const RE_UNIVERSIDADE = /Universidade Estadual (?:do |de |da )?[A-ZÀ-Ú][a-zà-ú]+(?:[ -](?:do |de |da )?[A-ZÀ-Ú][a-zà-ú]+)*/;
const RE_MUNICIPIO =
  /(?:Prefeitura Municipal|Munic[íi]pio|C[âa]mara Municipal|PREFEITURA MUNICIPAL|MUNIC[ÍI]PIO|C[ÂA]MARA MUNICIPAL) (?:de|do|da|DE|DO|DA) ([A-ZÀ-Ú][A-Za-zÀ-ú'’]+(?: (?:de|do|da|dos|das|DE|DO|DA|DOS|DAS) [A-ZÀ-Ú][A-Za-zÀ-ú'’]+| [A-ZÀ-Ú][A-Za-zÀ-ú'’]+){0,3})/;

/** Órgão citado no trecho (ou, sem ele, na página): universidade estadual, se houver. */
export function orgaoDoTexto(trecho: string, pagina: string): string | null {
  return (trecho.match(RE_UNIVERSIDADE) ?? pagina.match(RE_UNIVERSIDADE))?.[0] ?? null;
}

/** Município citado no trecho (cadernos municipais, como o dos municípios capixabas). */
export function municipioDoTexto(trecho: string): string | null {
  const m = trecho.match(RE_MUNICIPIO);
  return m ? nomeMunicipio(m[1]) : null;
}

async function buscarJson(url: string, doFetch: typeof fetch, comPausa: boolean, rotulo: string): Promise<RespostaPr> {
  let ultimoErro: unknown;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const resp = await doFetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (resp.ok) return (await resp.json()) as RespostaPr;
      throw new Error(`HTTP ${resp.status}`);
    } catch (e) {
      ultimoErro = e;
      if (tentativa < 3 && comPausa) await esperar(2000 * tentativa);
    }
  }
  throw new Error(`${rotulo}: ${descreverErro(ultimoErro)} — URL: ${url}`);
}

export function converterPagina(
  p: PaginaDiarioPr,
  fimPeriodo: string,
  cfg: ConfigDiario = { nome: "doe-pr", uf: "PR", baseUrl: BASE_PR },
): OportunidadeColetada | null {
  const texto = (p._source.conteudo ?? "").replace(/\s+/g, " ").trim();
  if (!texto) return null;
  const { diario_id, pagina } = p._source;
  const data = p._source.data && /^\d{4}-\d{2}-\d{2}$/.test(p._source.data) ? p._source.data : fimPeriodo;
  const url = diario_id && pagina ? `${cfg.baseUrl}/portal/edicoes/download/${diario_id}/${pagina}` : cfg.baseUrl;
  const governo = `Governo ${PREPOSICAO_UF[cfg.uf]} ${NOMES_UF[cfg.uf]}`;
  const base = { fonte: cfg.nome, idExterno: p._id, uf: cfg.uf, codigoIbge: null, dataPublicacao: data, url };

  const montar = (trecho: string) => {
    const municipio = municipioDoTexto(trecho);
    const orgao = orgaoDoTexto(trecho, texto) ?? (municipio ? `Prefeitura de ${municipio}` : null);
    const local = municipio ? `em ${municipio}` : `— ${orgao ?? governo}`;
    return { municipio, orgao, local };
  };

  const r = classificarDocumento(texto);
  if (r) {
    const { municipio, orgao, local } = montar(r.trecho);
    return {
      ...base,
      municipio,
      orgao,
      titulo: tituloOportunidade(r.tipo, r.termosTi, local),
      tipo: r.tipo,
      trecho: r.trecho,
      termosTi: r.termosTi,
    };
  }
  const prev = classificarPrevisao(texto);
  if (prev) {
    const { municipio, orgao, local } = montar(prev.trecho);
    return {
      ...base,
      idExterno: `${p._id}#previsto`,
      municipio,
      orgao,
      titulo: tituloPrevisao(prev.tipo, local),
      tipo: prev.tipo,
      trecho: prev.trecho,
      termosTi: [],
      sinal: prev.sinal,
    };
  }
  return null;
}

export function criarFonteDiarioEstadual(cfg: ConfigDiario): Fonte {
  const rotulo = cfg.nome.toUpperCase();
  return {
    nome: cfg.nome,
    async coletar(periodoPedido, opcoes = {}) {
      const doFetch = opcoes.fetch ?? fetch;
      const pausa = opcoes.fetch ? 0 : PAUSA_MS;
      const periodo = periodoComAtraso(periodoPedido);
      const avisos: string[] = [];
      const vistas = new Set<string>();
      const resultado: OportunidadeColetada[] = [];
      let consultasOk = 0;
      let interrompida = false;

      consultas: for (const q of CONSULTAS_DOE_PR) {
        for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
          if (prazoEsgotado(opcoes)) {
            interrompida = true;
            break consultas;
          }
          let r: RespostaPr;
          try {
            r = await buscarJson(montarUrlBusca(q, periodo, pagina, cfg.baseUrl), doFetch, pausa > 0, rotulo);
          } catch (e) {
            avisos.push(descreverErro(e));
            continue consultas;
          } finally {
            await esperar(pausa);
          }
          if (pagina === 0) consultasOk++;
          const hits = r.hits?.hits ?? [];
          for (const h of hits) {
            if (vistas.has(h._id)) continue; // mesma página achada por outra consulta
            vistas.add(h._id);
            const op = converterPagina(h, periodo.ate, cfg);
            if (op) resultado.push(op);
          }
          if (hits.length < POR_PAGINA || (pagina + 1) * POR_PAGINA >= (r.hits?.total ?? 0)) break;
          if (pagina === MAX_PAGINAS - 1) avisos.push(`consulta ${q}: limite de ${MAX_PAGINAS} páginas atingido`);
        }
      }
      if (consultasOk === 0 && avisos.length > 0) throw new Error(avisos[0]);
      return { itens: resultado, avisos, interrompida };
    },
  };
}

export const doePr = criarFonteDiarioEstadual({ nome: "doe-pr", uf: "PR", baseUrl: BASE_PR });
export const doeEs = criarFonteDiarioEstadual({ nome: "doe-es", uf: "ES", baseUrl: BASE_ES });
