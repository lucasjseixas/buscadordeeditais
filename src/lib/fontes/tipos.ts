import type { TipoSelecao } from "@/lib/ti";
import type { Uf } from "@/lib/uf";
import type { Sinal } from "@/lib/previsao";

/** Uma oportunidade (concurso ou processo seletivo) já normalizada, pronta para salvar. */
export interface OportunidadeColetada {
  /** Nome da fonte, ex.: "querido-diario". */
  fonte: string;
  /** Identificador único dentro da fonte (usado para não duplicar). */
  idExterno: string;
  titulo: string;
  tipo: TipoSelecao;
  orgao: string | null;
  municipio: string | null;
  /** Estado (sigla). */
  uf: Uf | null;
  /** Código IBGE de 7 dígitos do município, quando houver. */
  codigoIbge: string | null;
  /** Data de publicação no formato AAAA-MM-DD. */
  dataPublicacao: string;
  /** Link para o documento original. */
  url: string;
  /** Trecho do texto onde o concurso/termos de TI aparecem. */
  trecho: string;
  termosTi: string[];
  /**
   * Preenchido = concurso PREVISTO (ainda sem edital): qual sinal foi achado.
   * Vazio = edital de abertura.
   */
  sinal?: Sinal | null;
}

export interface PeriodoColeta {
  /** AAAA-MM-DD, inclusivo. */
  desde: string;
  /** AAAA-MM-DD, inclusivo. */
  ate: string;
}

export interface OpcoesColeta {
  /** fetch alternativo (testes). Quando informado, as pausas entre requisições são desligadas. */
  fetch?: typeof fetch;
  /**
   * Horário limite (Date.now()) para a fonte parar de buscar e devolver o que já tem.
   * Evita que a função serverless seja morta no meio e perca tudo.
   */
  prazo?: number;
}

export interface ResultadoColeta {
  itens: OportunidadeColetada[];
  /** Falhas que não impediram a coleta (ex.: uma consulta que deu HTTP 503). */
  avisos: string[];
  /** true se a fonte parou antes do fim por causa do prazo. */
  interrompida: boolean;
}

/** Contrato que toda fonte de dados implementa. Adicionar uma fonte = criar um arquivo novo com isto. */
export interface Fonte {
  nome: string;
  coletar(periodo: PeriodoColeta, opcoes?: OpcoesColeta): Promise<ResultadoColeta>;
}

/** true se o prazo informado já passou. */
export function prazoEsgotado(opcoes: OpcoesColeta): boolean {
  return opcoes.prazo !== undefined && Date.now() >= opcoes.prazo;
}
