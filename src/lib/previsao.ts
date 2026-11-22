/**
 * Concursos PREVISTOS: atos que costumam vir meses antes do edital de abertura.
 * Aqui não se filtra cargo/área (de propósito): qualquer concurso ou processo
 * seletivo previsto conta. Sinais reconhecidos:
 *
 * - banca: contratação da empresa/instituição que vai organizar o concurso
 *   (licitação, dispensa, extrato de contrato). É o sinal mais forte.
 * - comissao: nomeação da comissão organizadora / de estudos do concurso.
 * - autorizacao: ato que autoriza a realização do concurso.
 *
 * Não é previsão: o próprio edital de abertura (já é a abertura) e atos de
 * etapas posteriores (resultado, nomeação…), que citam o concurso.
 */
import { normalizar, posicoes, recortar, type TipoSelecao } from "@/lib/ti";

export type Sinal = "banca" | "comissao" | "autorizacao";

export const ROTULO_SINAL: Record<Sinal, string> = {
  banca: "Banca em contratação",
  comissao: "Comissão do concurso nomeada",
  autorizacao: "Concurso autorizado",
};

export interface Previsao {
  sinal: Sinal;
  tipo: TipoSelecao;
  /** Trecho original que justificou. */
  trecho: string;
}

/** Menções a concurso/processo seletivo (a âncora de cada sinal). */
const SELECAO = ["concurso publico", "concursos publicos", "processo seletivo", "teste seletivo"];

/** O ato é de compra/contratação. */
const CONTRATACAO = [
  "licitacao",
  "pregao",
  "dispensa",
  "inexigibilidade",
  "contratacao",
  "contrato",
  "extrato",
  "termo de referencia",
  "chamamento",
  "proposta",
  "aviso de",
  "objeto",
];
/** O objeto da contratação é organizar/realizar o concurso. */
const OBJETO_BANCA = [
  "realizacao de concurso",
  "realizacao do concurso",
  "realizacao de processo seletivo",
  "realizacao do processo seletivo",
  "organizacao e realizacao",
  "organizacao, elaboracao",
  "planejamento, organizacao",
  "servicos de organizacao",
  "servicos tecnicos especializados",
  "empresa especializada",
  "instituicao especializada",
  "banca examinadora",
  "banca organizadora",
  "aplicacao de provas",
  "elaboracao de provas",
];
const COMISSAO = [
  "comissao organizadora",
  "comissao especial",
  "comissao de estudos",
  "comissao de acompanhamento",
  "comissao coordenadora",
  "comissao de fiscalizacao",
  "comissao do concurso",
  "comissao para",
];
const DESIGNA = ["institui", "instituir", "nomeia", "nomear", "designa", "designar", "constitui", "constituir", "fica criada", "cria"];
const AUTORIZACAO = [
  "autoriza a realizacao",
  "autorizada a realizacao",
  "autorizado a realizar",
  "autorizacao para realizacao",
  "autorizacao para a realizacao",
  "fica autorizado o concurso",
  "fica autorizada a abertura",
];
/** Etapas de concurso já em andamento ou encerrado: não é previsão. */
const JA_EM_ANDAMENTO = [
  "resultado",
  "classificacao",
  "classificados",
  "aprovados",
  "convocacao",
  "convoca",
  "nomeacao de candidatos",
  "nomeia o candidato",
  "inscritos",
  "gabarito",
  "recurso",
  "prova objetiva",
  "local de prova",
  "prorroga",
  "validade",
  "rescisao",
  "aditivo",
  "acrescimo",
  "reajuste",
];

/**
 * Inscrições abertas = já é o edital, não previsão. (Não usa ABERTURA_FORTE de
 * ti.ts: lá "realização de concurso" conta como abertura, mas aqui é justamente
 * o objeto da contratação da banca.)
 */
const INSCRICOES_ABERTAS = [
  "abertura de inscricoes",
  "abertura das inscricoes",
  "inscricoes abertas",
  "inscricoes estarao abertas",
  "periodo de inscricao",
  "periodo de inscricoes",
  "torna publica a abertura",
  "torna publico a abertura",
  "encontram abertas",
  "abertura de processo seletivo",
  "abertura do processo seletivo",
  "abertura de concurso",
  "abertura do concurso",
  "abertura pss",
  "torna publica a realizacao",
  "torna publico a realizacao",
];

/** Palavras de compra/contrato no título: um "EDITAL" com elas é de licitação, não do concurso. */
const TITULO_COMPRA = ["licitacao", "pregao", "dispensa", "inexigibilidade", "extrato", "contrato", "chamamento", "tomada de precos"];

/**
 * O ato é o próprio edital do concurso/PSS ("EDITAL 191/2026 - ABERTURA PSS…",
 * "EDITAL N.º 123/2026 PROCESSO SELETIVO SIMPLIFICADO…"): já é a abertura
 * (casos Chopinzinho e Rio Negro/AMP, nov/2026).
 */
function ehEditalDoConcurso(t: string): boolean {
  const titulo = t.slice(0, 400);
  return (
    posicoes(titulo, ["edital"]).length > 0 &&
    posicoes(titulo, SELECAO).length > 0 &&
    posicoes(titulo, TITULO_COMPRA).length === 0
  );
}

/**
 * Leis, resoluções, regimentos: falam em "realização de concurso" em tese (caso
 * Saudade do Iguaçu/AMP). Só o TÍTULO do ato conta: decretos citam leis no
 * preâmbulo ("…que lhe confere a Lei Orgânica…", caso Palmeira/AMP).
 */
function ehNorma(t: string): boolean {
  return (
    posicoes(t.slice(0, 600), ["regimento interno", "sanciono", "promulga", "promulgo"]).length > 0 ||
    /(?<![a-z])(lei|resolucao)\s+(complementar\s+|municipal\s+)?(n[o.º°]|numero)/.test(t.slice(0, 150))
  );
}

const JANELA = 350;

function janela(t: string, p: number) {
  return t.slice(Math.max(0, p - JANELA), p + JANELA);
}

/**
 * Procura um sinal de concurso previsto. Para um ato único (matéria da AMP)
 * ou um trecho; num diário inteiro, cada menção é avaliada na sua janela.
 */
export function classificarPrevisao(texto: string): Previsao | null {
  const t = normalizar(texto).replace(/\s+/g, " ");
  const original = texto.replace(/\s+/g, " ");
  const orig = original.length === t.length ? original : t;

  // O próprio edital de abertura não é previsão (ele cita "empresa especializada", "comissão"…).
  if (posicoes(t.slice(0, 1500), INSCRICOES_ABERTAS).length > 0) return null;
  if (ehEditalDoConcurso(t) || ehNorma(t)) return null;
  if (posicoes(t.slice(0, 600), ["edital de abertura"]).length > 0) return null;

  for (const p of posicoes(t, SELECAO).sort((a, b) => a - b)) {
    const j = janela(t, p);
    if (posicoes(j, JA_EM_ANDAMENTO).length > 0) continue;
    if (posicoes(j, INSCRICOES_ABERTAS).length > 0) continue;
    const tipo: TipoSelecao = posicoes(j, ["concurso publico", "concursos publicos"]).length > 0 ? "concurso" : "processo_seletivo";
    const trecho = () => recortar(orig, p - JANELA, p + JANELA).slice(0, 2000);

    if (posicoes(j, AUTORIZACAO).length > 0) return { sinal: "autorizacao", tipo, trecho: trecho() };
    if (posicoes(j, OBJETO_BANCA).length > 0 && posicoes(j, CONTRATACAO).length > 0) {
      return { sinal: "banca", tipo, trecho: trecho() };
    }
    if (posicoes(j, COMISSAO).length > 0 && posicoes(j, DESIGNA).length > 0) {
      return { sinal: "comissao", tipo, trecho: trecho() };
    }
  }
  return null;
}

/** "Concurso público previsto em Osasco" */
export function tituloPrevisao(tipo: TipoSelecao, local: string): string {
  return `${tipo === "concurso" ? "Concurso público" : "Processo seletivo"} previsto ${local}`.trim();
}

/** Contratos de banca que já existem (aditivo, prorrogação…): o concurso não é novidade. */
const CONTRATO_EXISTENTE = ["aditivo", "prorrogacao", "acrescimo", "reajuste", "rescisao", "apostilamento"];

/**
 * Classifica o OBJETO de uma contratação do PNCP (texto curto, ex.:
 * "Contratação de instituição especializada para a organização e execução de
 * concurso público do Município de Campo Bonito"). Como toda contratação do
 * PNCP já é uma compra, basta: menção a concurso/processo seletivo + um verbo
 * de organizar/realizar. "Certame" sozinho não conta (é usado em compras comuns).
 */
export function classificarObjetoContratacao(objeto: string): Previsao | null {
  const t = normalizar(objeto).replace(/\s+/g, " ");
  if (posicoes(t, SELECAO).length === 0) return null;
  if (!/(?<![a-z])(realiza|organiza|execu|planej|elabora|aplica|operacionaliza|condu)/.test(t)) return null;
  if (posicoes(t, CONTRATO_EXISTENTE).length > 0) return null;
  return {
    sinal: "banca",
    tipo: posicoes(t, ["concurso publico", "concursos publicos"]).length > 0 ? "concurso" : "processo_seletivo",
    trecho: objeto.replace(/\s+/g, " ").trim().slice(0, 2000),
  };
}
