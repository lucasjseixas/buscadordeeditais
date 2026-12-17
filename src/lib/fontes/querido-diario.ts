import { classificar, classificarDocumento, tituloOportunidade } from "@/lib/ti";
import { ehUf, ufDe, type Uf } from "@/lib/uf";
import { classificarPrevisao, tituloPrevisao } from "@/lib/previsao";
import { prazoEsgotado, type Fonte, type OportunidadeColetada, type PeriodoColeta } from "./tipos";
import { descreverErro, esperar, nomeMunicipio } from "./util";

export { descreverErro } from "./util";

/**
 * Fonte: Querido Diário (Open Knowledge Brasil)
 * https://queridodiario.ok.org.br — API pública e gratuita com o texto dos
 * diários oficiais de municípios brasileiros. É onde prefeituras publicam os
 * editais de concurso e de processo seletivo.
 *
 * Documentação: https://docs.queridodiario.ok.org.br/en/latest/using/public-api.html
 * A documentação pede no máximo ~60 requisições por minuto.
 *
 * Endereço novo (nov/2026): o antigo api.queridodiario.ok.org.br parou de aceitar HTTPS.
 * Os parâmetros published_since/published_until/offset e os nomes
 * dos campos da resposta (abaixo, em GazetteQD) foram conferidos numa execução real.
 * Swagger: https://api.queridodiario.org.br/docs
 */

const BASE_URL = process.env.QUERIDO_DIARIO_URL ?? "https://api.queridodiario.org.br";
/**
 * Estados coletados (sigla, separados por vírgula). A API não filtra por estado:
 * a busca é nacional e o filtro é feito aqui (em 3 dias, cada consulta traz
 * poucas dezenas de diários; ~60% são de PR+SP).
 */
const UFS_COLETA: readonly Uf[] = (process.env.QUERIDO_DIARIO_UFS ?? "PR,SP,ES,MS")
  .split(",")
  .map((s) => s.trim().toUpperCase())
  .filter(ehUf);
const TAMANHO_PAGINA = 100;
const MAX_PAGINAS_POR_CONSULTA = 20;
const PAUSA_ENTRE_REQUISICOES_MS = 1100;

/**
 * Consultas enviadas à API. Cada resultado ainda passa pelo classificador
 * (src/lib/ti.ts), então aqui o objetivo é só trazer candidatos.
 */
const TERMOS_BUSCA = [
  '"analista de sistemas"',
  '"técnico em informática"',
  '"técnico de informática"',
  '"analista de ti"',
  '"tecnologia da informação"',
  "programador",
  "desenvolvedor",
  "informática",
  "biólogo",
  '"engenheiro ambiental"',
  '"engenharia ambiental"',
  "sanitarista",
  '"analista ambiental"',
  '"fiscal ambiental"',
  '"técnico em meio ambiente"',
  '"gestor ambiental"',
];
/**
 * Sintaxe da busca (Elasticsearch simple query string): espaço = OU, "+" = E,
 * "|" = OU, parênteses agrupam. Ver https://docs.queridodiario.ok.org.br/en/latest/advanced-search.html
 * Cada consulta exige concurso/seletivo E o termo de TI.
 */
/** Concursos previstos (qualquer cargo): contratação da banca, comissão, autorização. Só os trechos são lidos. */
export const CONSULTA_PREVISAO =
  '("concurso público" | "processo seletivo") + ("realização de concurso" | "organização e realização" | "comissão organizadora" | "banca organizadora" | "autoriza a realização")';

export const CONSULTAS: readonly string[] = [...TERMOS_BUSCA.map((t) => `(concurso | seletivo) + ${t}`), CONSULTA_PREVISAO];

interface GazetteQD {
  territory_id: string;
  territory_name?: string;
  state_code?: string;
  date: string;
  edition?: string | null;
  is_extra_edition?: boolean;
  url: string;
  txt_url?: string | null;
  excerpts?: string[];
}

interface RespostaQD {
  total_gazettes?: number;
  gazettes?: GazetteQD[];
}

export function montarUrl(consulta: string, periodo: PeriodoColeta, offset: number): string {
  const params = new URLSearchParams({
    querystring: consulta,
    published_since: periodo.desde,
    published_until: periodo.ate,
    excerpt_size: "500",
    number_of_excerpts: "5",
    size: String(TAMANHO_PAGINA),
    offset: String(offset),
    sort_by: "descending_date",
  });
  return `${BASE_URL}/gazettes?${params.toString()}`;
}

/** UF do diário, se for de um estado coletado; senão null. */
function ufColetada(g: GazetteQD): Uf | null {
  const uf = ufDe(g.state_code, g.territory_id);
  return uf && UFS_COLETA.includes(uf) ? uf : null;
}

function limparTrecho(texto: string): string {
  return texto
    .replace(/<[^>]+>/g, "") // a API pode marcar destaques com tags
    .replace(/\s+/g, " ")
    .trim();
}

function montarOportunidade(
  g: GazetteQD,
  r: { tipo: "concurso" | "processo_seletivo"; termosTi: string[]; trecho: string },
): OportunidadeColetada {
  const municipio = nomeMunicipio(g.territory_name);
  return {
    fonte: "querido-diario",
    // Um diário (município + data + edição) vira uma oportunidade. A URL do arquivo é única.
    idExterno: g.url,
    titulo: tituloOportunidade(r.tipo, r.termosTi, municipio ? `em ${municipio}` : ""),
    tipo: r.tipo,
    orgao: municipio ? `Prefeitura de ${municipio}` : null,
    municipio,
    uf: ufColetada(g),
    codigoIbge: g.territory_id ? String(g.territory_id) : null,
    dataPublicacao: g.date,
    url: g.url,
    trecho: r.trecho.slice(0, 2000),
    termosTi: r.termosTi,
  };
}

/**
 * Avaliação rápida só com os trechos (excerpts) devolvidos pela API.
 * Retorna null se não for de um estado coletado ou se os trechos não bastarem.
 */
export function converterGazette(g: GazetteQD): OportunidadeColetada | null {
  if (!ufColetada(g)) return null;
  const trechos = (g.excerpts ?? []).map(limparTrecho).filter(Boolean);
  // Cada trecho é avaliado separadamente; só os aprovados entram no resultado.
  const aprovados = trechos
    .map((t) => ({ t, c: classificar(t) }))
    // Exige abertura clara (ver Classificacao.abertura): sem ela, o trecho pode ser comissão de
    // estudos, nomeação, desclassificação etc. que só CITA o edital de abertura (casos Osasco,
    // Marília, Campinas, Paulínia — 2026). Nesses casos o diário inteiro é lido (classificarDocumento).
    .filter((x) => x.c.termosTi.length > 0 && x.c.tipo && x.c.abertura && !x.c.etapaPosterior);
  if (aprovados.length === 0) return null;
  return montarOportunidade(g, {
    tipo: aprovados.some((x) => x.c.tipo === "concurso") ? "concurso" : "processo_seletivo",
    termosTi: [...new Set(aprovados.flatMap((x) => x.c.termosTi))],
    trecho: aprovados.map((x) => x.t).join(" … "),
  });
}

/**
 * Concurso PREVISTO nos trechos do diário (qualquer cargo). Usa outro id
 * (#previsto): o mesmo diário pode trazer um edital aberto e um previsto.
 */
export function converterPrevisao(g: GazetteQD): OportunidadeColetada | null {
  const uf = ufColetada(g);
  if (!uf) return null;
  for (const trecho of (g.excerpts ?? []).map(limparTrecho)) {
    const p = classificarPrevisao(trecho);
    if (!p) continue;
    const municipio = nomeMunicipio(g.territory_name);
    return {
      fonte: "querido-diario",
      idExterno: `${g.url}#previsto`,
      titulo: tituloPrevisao(p.tipo, municipio ? `em ${municipio}` : ""),
      tipo: p.tipo,
      orgao: municipio ? `Prefeitura de ${municipio}` : null,
      municipio,
      uf,
      codigoIbge: g.territory_id ? String(g.territory_id) : null,
      dataPublicacao: g.date,
      url: g.url,
      trecho: p.trecho,
      termosTi: [],
      sinal: p.sinal,
    };
  }
  return null;
}

/** Avaliação completa: baixa o texto inteiro do diário (txt_url) e analisa. */
export async function converterGazetteTextoCompleto(
  g: GazetteQD,
  doFetch: typeof fetch,
): Promise<OportunidadeColetada | null> {
  if (!ufColetada(g) || !g.txt_url) return null;
  const resp = await doFetch(g.txt_url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!resp.ok) return null; // um diário sem texto não deve derrubar a coleta inteira
  const r = classificarDocumento(await resp.text());
  return r ? montarOportunidade(g, r) : null;
}

const TENTATIVAS = 3;
const TIMEOUT_MS = 30_000;

/**
 * Faz a requisição com timeout e até 3 tentativas (a API às vezes oscila).
 * Em caso de falha, o erro traz a URL e a causa de rede real
 * (ex.: ENOTFOUND, ECONNREFUSED, UND_ERR_CONNECT_TIMEOUT, erro de certificado).
 */
async function buscarJson(url: string, doFetch: typeof fetch, comPausa: boolean): Promise<RespostaQD> {
  let ultimoErro: unknown;
  for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa++) {
    try {
      const resp = await doFetch(url, {
        headers: { Accept: "application/json", "User-Agent": "buscador-editais/0.1" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (resp.status >= 500 || resp.status === 429) {
        throw new Error(`HTTP ${resp.status}`);
      }
      if (!resp.ok) {
        // Erro 4xx não melhora tentando de novo (provavelmente parâmetro inválido).
        const corpo = await resp.text().catch(() => "");
        throw Object.assign(new Error(`HTTP ${resp.status}: ${corpo.slice(0, 300)}`), { definitivo: true });
      }
      return (await resp.json()) as RespostaQD;
    } catch (e) {
      ultimoErro = e;
      if ((e as { definitivo?: boolean }).definitivo) break;
      if (tentativa < TENTATIVAS && comPausa) await esperar(2000 * tentativa);
    }
  }
  throw new Error(`Querido Diário: ${descreverErro(ultimoErro)} — URL: ${url}`);
}

export const queridoDiario: Fonte = {
  nome: "querido-diario",
  async coletar(periodo, opcoes = {}) {
    const doFetch = opcoes.fetch ?? fetch;
    const comPausa = !opcoes.fetch;
    const porId = new Map<string, OportunidadeColetada>();
    /** Diários (dos estados coletados) cujo texto completo já foi lido nesta execução. */
    const textosLidos = new Set<string>();
    const avisos: string[] = [];
    let consultasOk = 0;
    let interrompida = false;
    let primeira = true;

    consultas: for (const consulta of CONSULTAS) {
      for (let pagina = 0; pagina < MAX_PAGINAS_POR_CONSULTA; pagina++) {
        if (prazoEsgotado(opcoes)) {
          interrompida = true;
          break consultas;
        }
        if (!primeira && comPausa) await esperar(PAUSA_ENTRE_REQUISICOES_MS);
        primeira = false;

        let dados: RespostaQD;
        try {
          dados = await buscarJson(montarUrl(consulta, periodo, pagina * TAMANHO_PAGINA), doFetch, comPausa);
        } catch (e) {
          // Uma consulta que falha não descarta o que as outras já trouxeram.
          avisos.push(descreverErro(e));
          continue consultas;
        }
        if (pagina === 0) consultasOk++;
        const gazettes = dados.gazettes ?? [];

        for (const g of gazettes) {
          if (!ufColetada(g)) continue;
          const previsto = converterPrevisao(g);
          if (previsto && !porId.has(previsto.idExterno)) porId.set(previsto.idExterno, previsto);
          // A consulta de previsão não traz cargos: não vale baixar o diário inteiro atrás de edital aberto.
          if (consulta === CONSULTA_PREVISAO) continue;
          let op = converterGazette(g);
          if (!op && g.txt_url && !textosLidos.has(g.txt_url) && !prazoEsgotado(opcoes)) {
            textosLidos.add(g.txt_url);
            if (comPausa) await esperar(PAUSA_ENTRE_REQUISICOES_MS);
            op = await converterGazetteTextoCompleto(g, doFetch).catch(() => null);
          }
          if (!op) continue;
          const existente = porId.get(op.idExterno);
          if (existente) {
            // Mesmo diário achado por outra consulta: junta os termos encontrados.
            existente.termosTi = [...new Set([...existente.termosTi, ...op.termosTi])];
            if (op.trecho.length > existente.trecho.length) existente.trecho = op.trecho;
            if (op.tipo === "concurso") existente.tipo = "concurso";
          } else {
            porId.set(op.idExterno, op);
          }
        }

        if (gazettes.length < TAMANHO_PAGINA) break;
        if (pagina === MAX_PAGINAS_POR_CONSULTA - 1) {
          avisos.push(`consulta ${consulta}: limite de ${MAX_PAGINAS_POR_CONSULTA} páginas atingido, resultados truncados`);
        }
      }
    }

    // Se nenhuma consulta funcionou, é falha da fonte (API fora do ar), não um dia sem editais.
    if (consultasOk === 0 && avisos.length > 0) throw new Error(avisos[0]);
    return { itens: [...porId.values()], avisos, interrompida };
  },
};
