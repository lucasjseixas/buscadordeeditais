import { classificarObjetoContratacao, tituloPrevisao } from "@/lib/previsao";
import type { Uf } from "@/lib/uf";
import { prazoEsgotado, type Fonte, type OportunidadeColetada } from "./tipos";
import { descreverErro, esperar } from "./util";

/**
 * Fonte: PNCP — Portal Nacional de Contratações Públicas (https://pncp.gov.br).
 * Só para concursos PREVISTOS: a contratação da banca organizadora é publicada
 * ali meses antes do edital. Qualquer cargo (não filtra área).
 *
 * API de consulta (oficial, documentada em https://pncp.gov.br/api/consulta/swagger-ui/index.html):
 * GET /v1/contratacoes/publicacao?dataInicial=AAAAMMDD&dataFinal=…&codigoModalidadeContratacao=…&uf=…
 * Não tem busca por texto: lista TODAS as contratações do estado e o filtro
 * (objeto = organizar/realizar concurso) é feito aqui. A API de busca por texto
 * (/api/search) recusa conexões de scripts (testado em nov/2026).
 *
 * Limite de requisições: devolve HTTP 429 com uma página HTML. Fazemos ~1
 * requisição a cada 2,5 s e, no 429, esperamos e tentamos de novo.
 * Volume medido (PR, 1 semana, nov/2026): ~2.650 contratações, 56 páginas, 213 s.
 * Bancas aparecem quase sempre por dispensa, às vezes por pregão/concorrência.
 */

const BASE_URL = process.env.PNCP_URL ?? "https://pncp.gov.br/api/consulta";
const TAMANHO_PAGINA = 50; // máximo aceito pela API
const PAUSA_MS = 2500;
const TIMEOUT_MS = 60_000;
const USER_AGENT = "buscador-editais/0.1 (projeto academico; coleta 1x por dia)";

/** Modalidades consultadas (códigos do PNCP). Dispensa primeiro: é onde a maioria das bancas aparece. */
const MODALIDADES: ReadonlyArray<[number, string]> = [
  [8, "dispensa"],
  [9, "inexigibilidade"],
  [6, "pregão eletrônico"],
  [4, "concorrência eletrônica"],
];

interface ContratacaoPncp {
  numeroControlePNCP?: string;
  objetoCompra?: string;
  dataPublicacaoPncp?: string;
  anoCompra?: number;
  sequencialCompra?: number;
  orgaoEntidade?: { cnpj?: string; razaoSocial?: string };
  unidadeOrgao?: { municipioNome?: string; codigoIbge?: string; ufSigla?: string };
}

interface PaginaPncp {
  data?: ContratacaoPncp[];
  totalPaginas?: number;
}

/** "20261121" a partir de "2026-11-21" */
const dataPncp = (iso: string) => iso.replaceAll("-", "");

export function montarUrlPncp(uf: Uf, modalidade: number, desde: string, ate: string, pagina: number): string {
  const p = new URLSearchParams({
    dataInicial: dataPncp(desde),
    dataFinal: dataPncp(ate),
    codigoModalidadeContratacao: String(modalidade),
    uf,
    pagina: String(pagina),
    tamanhoPagina: String(TAMANHO_PAGINA),
  });
  return `${BASE_URL}/v1/contratacoes/publicacao?${p}`;
}

/** Link público da contratação no site do PNCP. */
export function linkPncp(c: ContratacaoPncp): string {
  const cnpj = c.orgaoEntidade?.cnpj;
  if (cnpj && c.anoCompra && c.sequencialCompra) return `https://pncp.gov.br/app/editais/${cnpj}/${c.anoCompra}/${c.sequencialCompra}`;
  return "https://pncp.gov.br/app/editais";
}

export function converterContratacao(c: ContratacaoPncp, uf: Uf, fonte: string): OportunidadeColetada | null {
  const p = classificarObjetoContratacao(c.objetoCompra ?? "");
  if (!p || !c.numeroControlePNCP) return null;
  const municipio = c.unidadeOrgao?.municipioNome?.trim() || null;
  return {
    fonte,
    idExterno: c.numeroControlePNCP,
    titulo: tituloPrevisao(p.tipo, municipio ? `em ${municipio}` : ""),
    tipo: p.tipo,
    orgao: c.orgaoEntidade?.razaoSocial ?? null,
    municipio,
    uf,
    codigoIbge: c.unidadeOrgao?.codigoIbge ?? null,
    dataPublicacao: (c.dataPublicacaoPncp ?? "").slice(0, 10),
    url: linkPncp(c),
    trecho: p.trecho,
    termosTi: [],
    sinal: p.sinal,
  };
}

async function buscarPagina(url: string, doFetch: typeof fetch, comPausa: boolean): Promise<PaginaPncp> {
  let ultimoErro: unknown;
  for (let tentativa = 1; tentativa <= 4; tentativa++) {
    try {
      const resp = await doFetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (resp.status === 204) return { data: [], totalPaginas: 0 }; // sem contratações no período
      if (resp.ok) return (await resp.json()) as PaginaPncp;
      throw new Error(resp.status === 429 ? "HTTP 429 (limite de requisições)" : `HTTP ${resp.status}`);
    } catch (e) {
      ultimoErro = e;
      if (tentativa < 4 && comPausa) await esperar(15_000 * tentativa);
    }
  }
  throw new Error(`PNCP: ${descreverErro(ultimoErro)} — URL: ${url}`);
}

/** Uma fonte por estado: cada uma cabe no tempo de uma função da Vercel. */
export function criarFontePncp(uf: Uf): Fonte {
  const nome = `pncp-${uf.toLowerCase()}`;
  return {
    nome,
    async coletar(periodo, opcoes = {}) {
      const doFetch = opcoes.fetch ?? fetch;
      const comPausa = !opcoes.fetch;
      const itens = new Map<string, OportunidadeColetada>();
      const avisos: string[] = [];
      let interrompida = false;
      let modalidadesOk = 0;

      modalidades: for (const [codigo, rotulo] of MODALIDADES) {
        let paginas = 1;
        for (let pagina = 1; pagina <= paginas; pagina++) {
          if (prazoEsgotado(opcoes)) {
            interrompida = true;
            break modalidades;
          }
          let dados: PaginaPncp;
          try {
            dados = await buscarPagina(montarUrlPncp(uf, codigo, periodo.desde, periodo.ate, pagina), doFetch, comPausa);
          } catch (e) {
            avisos.push(`${rotulo}: ${descreverErro(e)}`);
            continue modalidades;
          } finally {
            if (comPausa) await esperar(PAUSA_MS);
          }
          if (pagina === 1) modalidadesOk++;
          paginas = dados.totalPaginas ?? 1;
          for (const c of dados.data ?? []) {
            const op = converterContratacao(c, uf, nome);
            if (op) itens.set(op.idExterno, op);
          }
        }
      }
      if (modalidadesOk === 0 && avisos.length > 0) throw new Error(avisos[0]);
      return { itens: [...itens.values()], avisos, interrompida };
    },
  };
}

export const pncpPr = criarFontePncp("PR");
export const pncpEs = criarFontePncp("ES");
export const pncpMs = criarFontePncp("MS");
export const pncpSp = criarFontePncp("SP");
