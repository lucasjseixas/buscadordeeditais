/**
 * Classificação por palavras-chave: decide se um trecho de diário oficial
 * anuncia concurso/processo seletivo com vaga de uma das ÁREAS acompanhadas
 * (TI; biologia, engenharia ambiental/sanitária e meio ambiente). O nome "TI" em funções e
 * campos (termosTi) é histórico: vale para todas as áreas.
 *
 * Regras (calibradas com resultados reais do Querido Diário, nov/2026):
 * 1. Cada trecho é avaliado sozinho (o diário inteiro mistura assuntos).
 * 2. Trechos de compras/orçamento/contratos são descartados (pregão, dotação…).
 * 3. Precisa haver um termo de seleção (concurso, PSS…) E um termo de TI a até
 *    JANELA caracteres de distância.
 * 4. Termos genéricos ("informática", "tecnologia da informação") só contam se
 *    estiverem perto de uma palavra de cargo (cargo, vaga, técnico, analista…).
 *    Termos de cargo ("analista de sistemas", "programador"…) contam sozinhos.
 */

/** Remove acentos e passa para minúsculas. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    // Marcas de gênero ("Técnico(a)", "Engenheiro/a") viram espaços, mantendo o tamanho do texto.
    .replace(/(?<=[a-z])(?:\((?:a|o|as|os)\)|\/(?:a|o|as|os)(?![a-z]))/g, (m) => " ".repeat(m.length));
}

/** Nomes de cargo de TI: bastam por si só (normalizados). */
export const CARGOS_TI: readonly string[] = [
  "analista de sistemas",
  "analista de ti",
  "analista de tecnologia da informacao",
  "analista de suporte",
  "analista de informatica",
  "analista de dados",
  "analista de redes",
  "tecnico de ti",
  "tecnico em ti",
  "tecnico em informatica",
  "tecnico de informatica",
  "tecnico em tecnologia da informacao",
  "tecnico de tecnologia da informacao",
  "tecnico em redes",
  "tecnico de suporte",
  "assistente de informatica",
  "auxiliar de informatica",
  "agente de informatica",
  "programador",
  "programador de computador",
  "desenvolvedor",
  "engenheiro de software",
  "engenheiro da computacao",
  "engenheiro de computacao",
  "administrador de banco de dados",
  "administrador de redes",
  "cientista de dados",
  "web designer",
  "suporte em informatica",
  "operador de computador",
  "instrutor de informatica",
  "professor de informatica",
  "monitor de informatica",
  "estagiario de ti",
  "estagiario de informatica",
  // Femininos e variações frequentes nos quadros de vagas
  "tecnica de ti",
  "tecnica em ti",
  "tecnica em informatica",
  "tecnica de informatica",
  "tecnica em tecnologia da informacao",
  "tecnica em redes",
  "programadora",
  "desenvolvedora",
  "engenheira de software",
  "engenheira da computacao",
  "engenheira de computacao",
  "professora de informatica",
  "estagiaria de ti",
  "estagiaria de informatica",
  "analista em tecnologia da informacao",
  "agente de tecnologia da informacao",
  "assistente de tecnologia da informacao",
  "tecnico em processamento de dados",
  "tecnico de processamento de dados",
  "analista de processamento de dados",
  "tecnico em sistemas",
  "tecnico em desenvolvimento de sistemas",
  "tecnico em manutencao de computadores",
];

/** Termos genéricos de TI: só contam perto de uma palavra de cargo. */
export const TERMOS_GENERICOS_TI: readonly string[] = [
  "informatica",
  "tecnologia da informacao",
  "ciencia da computacao",
  "sistemas de informacao",
  "engenharia de software",
  "engenharia da computacao",
  "seguranca da informacao",
  "banco de dados",
  "redes de computadores",
  "ciencia de dados",
];

/** Compatibilidade: todos os termos de TI. */
export const TERMOS_TI: readonly string[] = [...CARGOS_TI, ...TERMOS_GENERICOS_TI];

/** Cargos de biologia, engenharia ambiental/sanitária e meio ambiente: bastam por si só. */
export const CARGOS_AMBIENTAL: readonly string[] = [
  "biologo",
  "biologa",
  "engenheiro ambiental",
  "engenheira ambiental",
  "engenheiro sanitarista",
  "engenheira sanitarista",
  "engenheiro ambiental e sanitarista",
  "engenheiro sanitarista e ambiental",
  "engenheiro ambiental e sanitario",
  "professor de biologia",
  "professor de ciencias biologicas",
  "estagiario de biologia",
  "estagiario de engenharia ambiental",
  "analista ambiental",
  "analista de meio ambiente",
  "fiscal ambiental",
  "fiscal de meio ambiente",
  "tecnico em meio ambiente",
  "tecnico de meio ambiente",
  "tecnico ambiental",
  "gestor ambiental",
  "tecnologo em gestao ambiental",
  // Femininos
  "professora de biologia",
  "professora de ciencias biologicas",
  "estagiaria de biologia",
  "estagiaria de engenharia ambiental",
  "tecnica em meio ambiente",
  "tecnica de meio ambiente",
  "tecnica ambiental",
  "gestora ambiental",
  "tecnologa em gestao ambiental",
];

/** Formações: só contam perto de uma palavra de cargo (aparecem em conteúdo programático). */
export const TERMOS_GENERICOS_AMBIENTAL: readonly string[] = [
  "biologia",
  "ciencias biologicas",
  "engenharia ambiental",
  "engenharia sanitaria",
  "engenharia ambiental e sanitaria",
  "engenharia sanitaria e ambiental",
  "gestao ambiental",
];

export type Area = "ti" | "ambiental";

export const AREAS: Record<Area, { rotulo: string; cargos: readonly string[]; genericos: readonly string[] }> = {
  ti: { rotulo: "TI", cargos: CARGOS_TI, genericos: TERMOS_GENERICOS_TI },
  ambiental: {
    rotulo: "Biologia/Meio Ambiente",
    cargos: CARGOS_AMBIENTAL,
    genericos: TERMOS_GENERICOS_AMBIENTAL,
  },
};

const CARGOS: readonly string[] = Object.values(AREAS).flatMap((a) => a.cargos);
const GENERICOS: readonly string[] = Object.values(AREAS).flatMap((a) => a.genericos);

/** Todos os termos de uma área (para filtrar no banco). */
export function termosDaArea(area: Area): string[] {
  return [...AREAS[area].cargos, ...AREAS[area].genericos];
}

/** Áreas a que pertencem os termos encontrados. */
export function areasDosTermos(termos: readonly string[]): Area[] {
  return (Object.keys(AREAS) as Area[]).filter((a) => termos.some((t) => termosDaArea(a).includes(t)));
}

/** "Processo seletivo com vagas de TI e Biologia/Meio Ambiente em Cascavel" */
export function tituloOportunidade(tipo: TipoSelecao, termos: readonly string[], local: string): string {
  const rotuloTipo = tipo === "concurso" ? "Concurso público" : "Processo seletivo";
  const areas = areasDosTermos(termos).map((a) => AREAS[a].rotulo);
  return `${rotuloTipo} com vagas de ${areas.join(" e ") || "TI"} ${local}`.trim();
}

const SELECAO = ["concurso publico", "concurso", "processo seletivo simplificado", "processo seletivo", "pss", "teste seletivo"];
const PALAVRAS_CARGO = ["cargo", "cargos", "vaga", "vagas", "funcao", "emprego", "tecnico", "analista", "assistente", "auxiliar", "agente", "professor", "instrutor", "engenheiro", "engenheira", "estagiario", "estagio", "inscricoes", "inscricao", "requisito", "requisitos", "escolaridade", "formacao"];
/** Indicam compra, orçamento ou contrato: o trecho é descartado. */
const EXCLUSOES = [
  "pregao",
  "licitacao",
  "dispensa de licitacao",
  "inexigibilidade",
  "dotacao",
  "dotacoes",
  "pessoa juridica",
  "contratacao de empresa",
  "empresa especializada",
  "extrato de contrato",
  "homologo",
  "adjudico",
  "ata de registro de precos",
  "aquisicao de",
  "locacao de",
  "elemento de despesa",
  "credito adicional",
  // Contratação da banca: "prestação de serviços técnicos especializados de ... realização de concurso"
  // (casos União Paulista/SP e Castro/PR, set–nov/2026)
  "contratacao de instituicao",
  "servicos tecnicos especializados",
  "servicos de organizacao",
  // "É vedada a realização de concurso público…" (lei de plano de cargos)
  "vedada a realizacao",
  "vedado a realizacao",
];

/** Distância máxima (em caracteres) entre os termos que precisam estar juntos. */
export const JANELA = 300;

export type TipoSelecao = "concurso" | "processo_seletivo";

export interface Classificacao {
  ehSelecao: boolean;
  tipo: TipoSelecao | null;
  /** Termos de TI aceitos (normalizados). */
  termosTi: string[];
  /** Motivo do descarte, útil para depurar. */
  descartado?: string;
  /** O trecho fala de nomeação/convocação/resultado (concurso já realizado). */
  etapaPosterior?: boolean;
  /**
   * O trecho anuncia claramente uma abertura: tem uma expressão forte de abertura
   * (não basta citar o "Edital de Abertura" de um concurso antigo) e nenhuma
   * palavra de etapa posterior (nomeação, resultado, desclassificação, local de prova…).
   */
  abertura?: boolean;
}

function regexTermo(termo: string): RegExp {
  const escapado = termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
  return new RegExp(`(?<![a-z0-9])${escapado}(?![a-z0-9])`, "g");
}

/** Posições (índice inicial) de todas as ocorrências de qualquer termo da lista. */
export function posicoes(texto: string, termos: readonly string[]): number[] {
  const out: number[] = [];
  for (const termo of termos) for (const m of texto.matchAll(regexTermo(termo))) out.push(m.index!);
  return out;
}

const perto = (a: number[], b: number[]) => a.some((x) => b.some((y) => Math.abs(x - y) <= JANELA));

/**
 * Usos de "informática" que descrevem uma habilidade de QUALQUER cargo, não uma
 * vaga de TI: "utilizar recursos de informática" nas atribuições do dentista,
 * "noções de informática" no conteúdo da prova (caso Cerro Azul/AMP, set/2026).
 * São apagados (trocados por espaços, mantendo as posições) antes de procurar
 * os termos genéricos. Cargos ("técnico em informática") não são afetados.
 */
const USO_GENERICO =
  /(?:recursos|programas|equipamentos|ferramentas|tecnologias?|sistemas|nocoes|conhecimentos?(?:\s+basicos)?|dominio|uso|utilizacao)\s+(?:de|da|em)\s+informatica/g;
const semUsoGenerico = (t: string) => t.replace(USO_GENERICO, (m) => " ".repeat(m.length));

/** Classifica UM trecho de texto. */
export function classificar(texto: string): Classificacao {
  const t = normalizar(texto).replace(/\s+/g, " ");
  const posSelecao = posicoes(t, SELECAO);
  const ehSelecao = posSelecao.length > 0;
  const tipo: TipoSelecao | null = !ehSelecao
    ? null
    : posicoes(t, ["concurso"]).length > 0
      ? "concurso"
      : "processo_seletivo";

  const exclusao = EXCLUSOES.find((e) => posicoes(t, [e]).length > 0);
  if (exclusao) return { ehSelecao, tipo, termosTi: [], descartado: `exclusão: ${exclusao}` };
  if (!ehSelecao) return { ehSelecao, tipo, termosTi: [], descartado: "sem concurso/PSS" };

  const posCargo = posicoes(t, PALAVRAS_CARGO);
  const termosTi: string[] = [];
  for (const cargo of CARGOS) {
    const p = posicoes(t, [cargo]);
    if (p.length && perto(p, posSelecao)) termosTi.push(cargo);
  }
  for (const termo of GENERICOS) {
    const p = posicoes(semUsoGenerico(t), [termo]);
    if (p.length && perto(p, posSelecao) && perto(p, posCargo)) termosTi.push(termo);
  }
  // Evita listar "informatica" quando já há "tecnico em informatica".
  const filtrados = termosTi.filter((x) => !termosTi.some((y) => y !== x && y.includes(x)));
  return {
    ehSelecao,
    tipo,
    termosTi: filtrados,
    descartado: filtrados.length ? undefined : "sem termo de TI perto de concurso/cargo",
    etapaPosterior: posicoes(t, ETAPA_POSTERIOR).length > 0 && posicoes(t, ABERTURA).length === 0,
    abertura: posicoes(t, ABERTURA_FORTE).length > 0 && posicoes(t, ETAPA_POSTERIOR_MATERIA).length === 0,
  };
}

/** É relevante para o app: o trecho anuncia seleção pública com cargo de TI. */
export function ehOportunidadeTi(texto: string): boolean {
  return classificar(texto).termosTi.length > 0;
}

/** Indicam que o texto é sobre concurso já realizado (nomeação, convocação, resultado), não edital aberto. */
const ETAPA_POSTERIOR = [
  "nomeia",
  "nomear",
  "nomeacao",
  "nomeados",
  "convoca",
  "convocacao",
  "convocados",
  "homologa",
  "homologacao",
  // "Fica homologado o Edital 03/2026 de Concurso Público" (caso Bragança Paulista/QD, nov/2026)
  "homologado",
  "homologada",
  "homologados",
  "homologar",
  // Atos posteriores que citam o edital de abertura (casos Campinas e Paulínia/SP, set/2026)
  "desclassificacao",
  "desclassificado",
  "desclassificados",
  "local de prova",
  "locais de prova",
  "local da prova",
  "horario e local",
  "local e horario",
  "resultado final",
  "classificacao final",
  "tomar posse",
  "posse",
  "exoneracao",
  "prorrogacao do prazo de validade",
  "extrato",
  // Listas de candidatos que citam o "edital de abertura" (casos Mogi Guaçu e Santos/QD, dez/2026)
  "indeferido",
  "indeferidos",
  "indeferida",
  "indeferidas",
  "habilitados",
  "classificacao previa",
];
/** Indicam edital com inscrições abertas. */
const ABERTURA = [
  "edital de abertura",
  "abertura de inscricoes",
  "abertura das inscricoes",
  "inscricoes abertas",
  "periodo de inscricao",
  "periodo de inscricoes",
  "inscricoes estarao abertas",
  "torna publica a abertura",
  "torna publico a abertura",
  "realizacao de concurso",
  "realizacao do concurso",
  "realizacao de processo seletivo",
  "realizacao do processo seletivo",
  "abertura de concurso",
  "abertura do concurso",
  "abertura de processo seletivo",
  "abertura do processo seletivo",
];

/**
 * Abertura "forte": exclui "edital de abertura", que atos posteriores citam o
 * tempo todo ("conforme o Edital de Abertura nº 04/2022" num ato de nomeação).
 */
export const ABERTURA_FORTE = ABERTURA.filter((a) => a !== "edital de abertura");

/**
 * O título de um ato indica concurso já realizado (nomeação, convocação,
 * resultado…) e nenhuma abertura? Usado para não baixar matérias inúteis.
 */
export function tituloEtapaPosterior(titulo: string): boolean {
  const t = normalizar(titulo);
  return posicoes(t, ETAPA_POSTERIOR).length > 0 && posicoes(t, ABERTURA).length === 0;
}

/**
 * Trecho [ini, fim) do texto sem cortar palavras ao meio: avança o início até
 * depois de um espaço e recua o fim até antes de um. Marca com "…" o que foi cortado.
 */
export function recortar(texto: string, ini: number, fim: number): string {
  let a = Math.max(0, ini);
  let b = Math.min(texto.length, fim);
  if (a > 0 && /\S/.test(texto[a - 1] ?? "")) {
    const espaco = texto.slice(a, b).search(/\s/);
    if (espaco !== -1) a += espaco;
  }
  if (b < texto.length && /\S/.test(texto[b] ?? "")) {
    const ultimo = texto.slice(a, b).search(/\s\S*$/);
    if (ultimo > 0) b = a + ultimo;
  }
  const miolo = texto.slice(a, b).replace(/\s+/g, " ").trim();
  return `${a > 0 ? "… " : ""}${miolo}${b < texto.length ? " …" : ""}`;
}

/** Acentos para exibir os termos (que são guardados normalizados, sem acento). */
const ACENTOS: Record<string, string> = {
  tecnico: "técnico",
  informatica: "informática",
  informacao: "informação",
  computacao: "computação",
  ciencia: "ciência",
  seguranca: "segurança",
  estagiario: "estagiário",
  funcao: "função",
  biologo: "biólogo",
  biologa: "bióloga",
  ciencias: "ciências",
  biologicas: "biológicas",
  sanitaria: "sanitária",
  sanitario: "sanitário",
  tecnologo: "tecnólogo",
  gestao: "gestão",
};

/** "tecnico em informatica" → "Técnico em informática" */
export function rotuloTermo(termo: string): string {
  const s = termo
    .split(" ")
    .map((p) => ACENTOS[p] ?? (p === "ti" ? "TI" : p))
    .join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Frase (limitada a 200 caracteres para cada lado) que contém a posição p. */
function frase(t: string, p: number): string {
  const ini = Math.max(t.lastIndexOf(". ", p), p - 200, 0);
  const proximo = t.indexOf(". ", p);
  const fim = Math.min(proximo === -1 ? t.length : proximo, p + 200);
  return t.slice(ini, fim);
}

/** Tamanho (para cada lado) da janela de texto analisada em volta de cada menção a concurso/PSS. */
export const JANELA_DOCUMENTO = 1500;

export interface ResultadoDocumento {
  tipo: TipoSelecao;
  termosTi: string[];
  /** Trecho original (com acentos) que justificou a aprovação. */
  trecho: string;
}

/**
 * Analisa o texto COMPLETO de um diário. Para cada menção a concurso/PSS que
 * seja de abertura de inscrições, olha a janela de texto em volta e exige um
 * cargo de TI nela. Ignora janelas de nomeação/convocação/resultado.
 */
export function classificarDocumento(texto: string): ResultadoDocumento | null {
  const t = normalizar(texto);
  // normalizar() costuma preservar o tamanho; se não preservar, os trechos saem sem acento.
  const original = t.length === texto.length ? texto : t;
  const posAbertura = posicoes(t, ABERTURA);
  if (posAbertura.length === 0) return null;

  const termos = new Set<string>();
  let tipo: TipoSelecao | null = null;
  let melhorTrecho = "";
  /** Fim da última janela aprovada: menções dentro dela já foram cobertas. */
  let coberto = -1;

  for (const p of posAbertura.sort((a, b) => a - b)) {
    // Só pula menções já cobertas por uma janela APROVADA; uma menção rejeitada
    // (ex.: nomeação) não pode esconder uma abertura logo depois dela.
    if (p < coberto) continue;
    const ini = Math.max(0, p - 300);
    const fim = Math.min(t.length, p + JANELA_DOCUMENTO);
    const janela = t.slice(ini, fim).replace(/\s+/g, " ");
    // O começo da janela (título do ato) diz se é abertura ou etapa posterior.
    const cabecalho = t.slice(ini, Math.min(t.length, p + 200));
    if (posicoes(cabecalho, ETAPA_POSTERIOR).length > 0) continue;
    // Compras/orçamento na MESMA frase da menção (ex.: "contratação de empresa para a
    // realização de concurso"). A frase vai do último ". " antes até o próximo ". " depois.
    if (posicoes(frase(t, p), EXCLUSOES).length > 0) continue;
    if (posicoes(janela, SELECAO).length === 0) continue;

    const encontrados = CARGOS.filter((c) => posicoes(janela, [c]).length > 0);
    const posCargo = posicoes(janela, PALAVRAS_CARGO);
    for (const g of GENERICOS) {
      const pg = posicoes(semUsoGenerico(janela), [g]);
      if (pg.length && perto(pg, posCargo)) encontrados.push(g);
    }
    if (encontrados.length === 0) continue;

    coberto = fim;
    encontrados.forEach((e) => termos.add(e));
    tipo ??= posicoes(janela, ["concurso"]).length > 0 ? "concurso" : "processo_seletivo";
    if (!melhorTrecho) melhorTrecho = recortar(original, ini, fim);
  }

  if (!tipo || termos.size === 0) return null;
  const lista = [...termos];
  return {
    tipo,
    termosTi: lista.filter((x) => !lista.some((y) => y !== x && y.includes(x))),
    trecho: melhorTrecho.slice(0, 2000),
  };
}

/** Início de uma matéria (título + preâmbulo) onde deve constar a abertura. */
export const CABECALHO_MATERIA = 1500;
/**
 * Na varredura do ato inteiro, o cabeçalho não pode falar de etapas do
 * concurso já em andamento. Atos de resultado citam o edital de abertura
 * ("Considerando o Edital nº 001/2026 de Abertura…") e trazem a lista de
 * candidatos por cargo, inclusive os de TI (caso Quitandinha/AMP, nov/2026).
 */
/** Só o preâmbulo: o corpo de um edital de abertura fala de "eventual nomeação", "recursos" etc. */
const CABECALHO_ETAPA = 600;
const ETAPA_POSTERIOR_MATERIA = [
  ...ETAPA_POSTERIOR,
  "resultado",
  "resultados",
  "gabarito",
  "recurso",
  "recursos",
  "heteroidentificacao",
  "deferidas",
  "deferidos",
  "indeferidas",
  "indeferidos",
  "classificados",
  "aprovados",
  "considerando o edital",
  // "DECRETO… Prorroga Validade de Concurso Público" (caso Contenda/AMP, out/2026)
  "prorroga validade",
  "prorroga a validade",
  "prorroga o prazo de validade",
  "prorrogacao da validade",
  "validade do concurso",
  // Atos de andamento comuns no DOE-SP (Centro Paula Souza, ARSESP, MP-SP — dez/2026)
  "designa",
  "designados",
  "banca examinadora",
  "comissao especifica",
  "defere",
  "indefere",
  "deferimento",
  "indeferimento",
  "classificacao previa",
  "listas provisorias",
  "lista provisoria",
  "habilitados",
  "habilitadas",
  "afericao",
];

/**
 * Seleção para CURSO, não para vaga de trabalho: pós-graduação, especialização,
 * residência (casos USP/EACH, Butantan e Adolfo Lutz no DOE-SP, dez/2026).
 * Só vale no preâmbulo: editais de professor citam "título de doutor".
 */
const SELECAO_CURSO = [
  "curso de especializacao",
  "cursos de especializacao",
  "pos-graduacao",
  "pos graduacao",
  "curso de doutorado",
  "curso de mestrado",
  "programa de residencia",
  "residencia medica",
  "residencia multiprofissional",
  "aluno especial",
  "alunos especiais",
  "ingressantes",
  "vestibular",
];

/**
 * O preâmbulo do ato fala de etapa já em andamento (resultado, convocação,
 * recursos…)? "Recursos Humanos" (nome de secretaria, comum no topo) não conta.
 */
function etapaPosteriorNoPreambulo(t: string): boolean {
  const preambulo = t.slice(0, CABECALHO_ETAPA).replace(/recursos\s+humanos/g, "");
  return posicoes(preambulo, ETAPA_POSTERIOR_MATERIA).length > 0 || posicoes(preambulo, SELECAO_CURSO).length > 0;
}

/** O ato é uma lei (plano de cargos, estatuto…), não um edital. */
function ehLei(t: string): boolean {
  const inicio = t.slice(0, 300);
  return (
    /(?<![a-z])lei\s+(complementar\s+|municipal\s+|ordinaria\s+)?(n[o.º°]|numero)/.test(inicio) ||
    posicoes(t.slice(0, CABECALHO_MATERIA), ["sanciono a seguinte lei", "promulgo a seguinte lei"]).length > 0
  );
}

/**
 * Analisa UMA matéria (um único ato, como na AMP). Diferente de um diário
 * completo, o ato inteiro é sobre o mesmo assunto: se o cabeçalho anuncia a
 * abertura de concurso/PSS, um cargo de TI no quadro de vagas conta mesmo
 * estando longe (editais longos listam os cargos milhares de caracteres depois).
 * Termos genéricos ("informática") continuam exigindo a janela curta, pois
 * aparecem no conteúdo programático ("noções de informática").
 */
export function classificarMateria(texto: string): ResultadoDocumento | null {
  const t = normalizar(texto);
  // Valem para o ato inteiro, antes de qualquer janela: um ato de resultado ou
  // uma lei não viram edital só porque citam o "Edital de Abertura" ou a
  // "realização de concurso" lá no meio (casos Nossa Senhora das Graças e
  // Bom Sucesso do Sul/AMP, set/2026).
  if (ehLei(t)) return null;
  if (etapaPosteriorNoPreambulo(t)) return null;

  const porJanela = classificarDocumento(texto);
  if (porJanela) return porJanela;

  const original = t.length === texto.length ? texto : t;
  const cabecalho = t.slice(0, CABECALHO_MATERIA);
  const posAbertura = posicoes(cabecalho, ABERTURA);
  if (posAbertura.length === 0) return null;
  if (posicoes(cabecalho, SELECAO).length === 0) return null;
  if (posAbertura.some((p) => posicoes(frase(t, p), EXCLUSOES).length > 0)) return null;

  const achados = CARGOS.map((c) => ({ c, p: posicoes(t, [c]) })).filter((x) => x.p.length > 0);
  if (achados.length === 0) return null;
  const nomes = achados.map((x) => x.c);
  // Trecho em volta da primeira menção ao cargo: é o que o usuário quer ver (a linha do quadro de vagas).
  const primeira = Math.min(...achados.flatMap((x) => x.p));
  const trecho = recortar(original, primeira - 400, primeira + 600);
  return {
    tipo: posicoes(cabecalho, ["concurso"]).length > 0 ? "concurso" : "processo_seletivo",
    termosTi: nomes.filter((x) => !nomes.some((y) => y !== x && y.includes(x))),
    trecho: trecho.slice(0, 2000),
  };
}
