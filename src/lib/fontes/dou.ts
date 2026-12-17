import { inflateRawSync } from "node:zlib";
import * as cheerio from "cheerio";
import { classificarMateria, normalizar, tituloEtapaPosterior, tituloOportunidade } from "@/lib/ti";
import { classificarPrevisao, tituloPrevisao } from "@/lib/previsao";
import type { Uf } from "@/lib/uf";
import { prazoEsgotado, type Fonte, type OportunidadeColetada, type PeriodoColeta } from "./tipos";
import { descreverErro, esperar } from "./util";
import { comTitulo } from "./amp";

/**
 * Fonte: Diário Oficial da União, Seção 3, pelo INLABS da Imprensa Nacional
 * (https://inlabs.in.gov.br) — portal oficial de dados abertos do DOU em XML.
 * É onde universidades e institutos federais publicam os próprios concursos
 * (docente, técnico-administrativo) e processos seletivos (professor substituto).
 *
 * Desde dez/2026 o portal de busca in.gov.br redireciona acessos automatizados;
 * o INLABS é o caminho previsto para processamento dos dados. Precisa de
 * cadastro gratuito: INLABS_EMAIL e INLABS_SENHA.
 *
 * Fluxo (testado em dez/2026):
 * - POST /logar.php (email, password) → cookie inlabs_session_cookie.
 * - GET /index.php?p=AAAA-MM-DD&dl=AAAA-MM-DD-DO3.zip (header "origem") → ZIP
 *   com um XML por ato: <article artCategory="Ministério da Educação/Universidade…"
 *   artType="Edital" pubDate="16/12/2026" pdfPage="…"> <Identifica/> <Texto/>.
 * - O arquivo do dia sai a partir das 10h de Brasília; edições extras saem em DO3E.
 * - Dia sem edição (fim de semana) não devolve um ZIP: é pulado.
 *
 * Só ficam as instituições federais de ensino de PR, SP, ES e MS (INSTITUICOES_UF).
 */

const BASE_URL = process.env.INLABS_URL ?? "https://inlabs.in.gov.br";
const PAUSA_MS = 1500;
const TIMEOUT_MS = 120_000;
const USER_AGENT = "buscador-editais/0.1 (projeto academico; coleta 1x por dia)";
/** Header exigido pelo download (valor do exemplo oficial da Imprensa Nacional). */
const ORIGEM = "736372697074";
export const SECOES: readonly string[] = ["DO3", "DO3E"];

/**
 * Instituições federais de ensino por UF, pelo nome normalizado (2º nível do artCategory).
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
  [/universidade federal do espirito santo/, "ES"],
  [/instituto federal de educacao, ciencia e tecnologia do espirito santo/, "ES"],
  [/universidade federal de mato grosso do sul/, "MS"],
  [/universidade federal da grande dourados/, "MS"],
  [/instituto federal de educacao, ciencia e tecnologia de mato grosso do sul/, "MS"],
];

export interface AtoDou {
  id: string;
  /** "Ministério da Educação/Universidade Federal do Paraná/Pró-Reitoria…" */
  categoria: string;
  tipo: string;
  /** "16/12/2026" */
  data: string;
  url: string;
  titulo: string;
  /** HTML do ato. */
  html: string;
}

/** UF da instituição (PR/SP/ES/MS) pela hierarquia do órgão; fora delas → null. */
export function ufDaInstituicao(hierarquia: string): Uf | null {
  const h = normalizar(hierarquia);
  return INSTITUICOES_UF.find(([re]) => re.test(h))?.[1] ?? null;
}

/** "Ministério da Educação/Universidade Federal do Paraná/Pró-Reitoria…" → "Universidade Federal do Paraná" */
export function instituicao(categoria: string): string | null {
  const lista = categoria.split("/").map((s) => s.trim());
  return lista[1] || lista[0] || null;
}

/**
 * Lê os arquivos de um ZIP (só "stored" e "deflate", que é o que o INLABS usa),
 * pelo diretório central. Evita uma dependência só para isto.
 */
export function lerZip(buf: Buffer): Map<string, Buffer> {
  const arquivos = new Map<string, Buffer>();
  // Fim do diretório central: assinatura 0x06054b50, procurada de trás para frente.
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new Error("ZIP inválido (sem diretório central)");
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("ZIP inválido (diretório central)");
    const metodo = buf.readUInt16LE(p + 10);
    const tamComprimido = buf.readUInt32LE(p + 20);
    const lenNome = buf.readUInt16LE(p + 28);
    const lenExtra = buf.readUInt16LE(p + 30);
    const lenComentario = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.subarray(p + 46, p + 46 + lenNome).toString("utf8");
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(inicio, inicio + tamComprimido);
    if (metodo === 0) arquivos.set(nome, dados);
    else if (metodo === 8) arquivos.set(nome, inflateRawSync(dados));
    p += 46 + lenNome + lenExtra + lenComentario;
  }
  return arquivos;
}

const atributo = (tag: string, nome: string) =>
  tag.match(new RegExp(`\\s${nome}="([^"]*)"`))?.[1]?.replace(/&amp;/g, "&").replace(/&quot;/g, '"') ?? "";
const cdata = (xml: string, tag: string) =>
  xml.match(new RegExp(`<${tag}>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>`))?.[1]?.trim() ?? "";

/** Atos de um XML do INLABS (normalmente um por arquivo). */
export function lerXml(xml: string): AtoDou[] {
  const atos: AtoDou[] = [];
  for (const m of xml.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g)) {
    const [, tag, corpo] = m;
    atos.push({
      id: atributo(tag, "idMateria") || atributo(tag, "id"),
      categoria: atributo(tag, "artCategory"),
      tipo: atributo(tag, "artType"),
      data: atributo(tag, "pubDate"),
      url: atributo(tag, "pdfPage").replace(/^http:/, "https:"),
      titulo: cdata(corpo, "Identifica"),
      html: cdata(corpo, "Texto"),
    });
  }
  return atos;
}

/** Texto do HTML do ato. */
export function textoDoAto(html: string): string {
  const $ = cheerio.load(html);
  $("br").replaceWith(" ");
  $("p, div, li, tr, td, th, table").each((_, el) => {
    $(el).prepend(" ").append(" ");
  });
  return $.root().text().replace(/\s+/g, " ").trim();
}

/** "23/11/2026" → "2026-11-23" */
function dataIso(br: string): string | null {
  const m = br.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Dias do período (AAAA-MM-DD), do mais antigo ao mais recente. */
export function diasDoPeriodo(periodo: PeriodoColeta): string[] {
  const dias: string[] = [];
  for (let d = new Date(`${periodo.desde}T12:00:00Z`); d <= new Date(`${periodo.ate}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    dias.push(d.toISOString().slice(0, 10));
  }
  return dias;
}

/** Classifica um ato; null se não for de uma instituição coberta ou não for edital de interesse. */
export function converterAto(a: AtoDou): OportunidadeColetada | null {
  const uf = ufDaInstituicao(a.categoria);
  if (!uf || !a.id) return null;
  const titulo = a.titulo.replace(/\s+/g, " ").trim();
  if (tituloEtapaPosterior(titulo)) return null; // resultado, nomeação, homologação…
  const completo = comTitulo(titulo, textoDoAto(a.html));
  const orgao = instituicao(a.categoria);
  const local = orgao ? `— ${orgao}` : "";
  const base = {
    fonte: "dou",
    idExterno: a.id,
    orgao,
    municipio: null,
    uf,
    codigoIbge: null,
    dataPublicacao: dataIso(a.data) ?? "",
    url: a.url || "https://www.in.gov.br/leiturajornal",
  };
  const r = classificarMateria(completo);
  if (r) return { ...base, titulo: tituloOportunidade(r.tipo, r.termosTi, local), tipo: r.tipo, trecho: r.trecho, termosTi: r.termosTi };
  const p = classificarPrevisao(completo);
  if (p) return { ...base, titulo: tituloPrevisao(p.tipo, local), tipo: p.tipo, trecho: p.trecho, termosTi: [], sinal: p.sinal };
  return null;
}

async function entrar(doFetch: typeof fetch): Promise<string> {
  const email = process.env.INLABS_EMAIL;
  const senha = process.env.INLABS_SENHA;
  if (!email || !senha) throw new Error("DOU: defina INLABS_EMAIL e INLABS_SENHA (cadastro gratuito em inlabs.in.gov.br)");
  const resp = await doFetch(`${BASE_URL}/logar.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
    body: new URLSearchParams({ email, password: senha }),
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  const cookie = resp.headers
    .getSetCookie()
    .find((c) => c.startsWith("inlabs_session_cookie="))
    ?.split(";")[0];
  if (!cookie) throw new Error(`DOU: login no INLABS recusado (HTTP ${resp.status}); confira INLABS_EMAIL/INLABS_SENHA`);
  return cookie;
}

/** ZIP da seção no dia, ou null se não houve edição. */
async function baixarSecao(dia: string, secao: string, cookie: string, doFetch: typeof fetch): Promise<Buffer | null> {
  const url = `${BASE_URL}/index.php?p=${dia}&dl=${dia}-${secao}.zip`;
  const resp = await doFetch(url, {
    headers: { Cookie: cookie, origem: ORIGEM, "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`DOU: HTTP ${resp.status} — ${dia} ${secao}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  // Sem edição no dia, o INLABS devolve uma página HTML em vez do ZIP ("PK").
  return buf.subarray(0, 2).toString("latin1") === "PK" ? buf : null;
}

export const dou: Fonte = {
  nome: "dou",
  async coletar(periodo, opcoes = {}) {
    const doFetch = opcoes.fetch ?? fetch;
    const pausa = opcoes.fetch ? 0 : PAUSA_MS;
    const avisos: string[] = [];
    let interrompida = false;
    const cookie = await entrar(doFetch); // sem login, a fonte inteira falha (e aparece como erro)

    const porId = new Map<string, OportunidadeColetada>();
    let baixados = 0;
    let falhas = 0;
    dias: for (const dia of diasDoPeriodo(periodo)) {
      for (const secao of SECOES) {
        if (prazoEsgotado(opcoes)) {
          interrompida = true;
          break dias;
        }
        let zip: Buffer | null;
        try {
          zip = await baixarSecao(dia, secao, cookie, doFetch);
        } catch (e) {
          falhas++;
          avisos.push(descreverErro(e));
          continue;
        } finally {
          await esperar(pausa);
        }
        if (!zip) continue;
        baixados++;
        for (const [nome, conteudo] of lerZip(zip)) {
          if (!nome.toLowerCase().endsWith(".xml")) continue;
          for (const ato of lerXml(conteudo.toString("utf8"))) {
            const op = converterAto(ato);
            if (!op) continue;
            if (!op.dataPublicacao) op.dataPublicacao = dia;
            porId.set(op.idExterno, op);
          }
        }
      }
    }
    // Nenhum arquivo baixado e todos com erro: falha da fonte, não "dia sem editais".
    if (baixados === 0 && falhas > 0) throw new Error(avisos[0]);
    return { itens: [...porId.values()], avisos, interrompida };
  },
};
