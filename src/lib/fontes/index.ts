import { amp } from "./amp";
import { dou } from "./dou";
import { doePr } from "./doe-pr";
import { doeSp } from "./doe-sp";
import { pncpPr, pncpSp } from "./pncp";
import { queridoDiario } from "./querido-diario";
import type { Fonte } from "./tipos";

/**
 * Fontes ativas. Para adicionar uma nova (ex.: Diário Oficial do Estado,
 * site de uma banca), crie um arquivo nesta pasta que implemente `Fonte`
 * e inclua-o aqui (e um cron em vercel.json).
 *
 * - amp: municípios do Paraná (quase todos publicam lá).
 * - querido-diario: municípios de PR e SP cobertos pelo projeto (240 de SP em
 *   nov/2026). A API às vezes fica fora do ar; nesses dias a fonte aparece com
 *   erro na página e o que faltou entra na coleta seguinte (que cobre 3 dias).
 * - pncp-pr / pncp-sp: só concursos PREVISTOS (contratação da banca), qualquer cargo.
 *   Um por estado porque a API não busca texto: lista todas as contratações.
 * - dou: Diário Oficial da União, atos do MEC — universidades e institutos
 *   federais de PR e SP (UFPR, UTFPR, UNILA, IFPR, UNIFESP, UFSCar, UFABC, IFSP).
 * - doe-pr / doe-sp: Diários Oficiais dos Estados — órgãos estaduais e universidades
 *   estaduais (UEL, UEM, UEPG, Unioeste… / USP, UNESP, Unicamp).
 */
export const FONTES: Fonte[] = [amp, queridoDiario, pncpPr, pncpSp, dou, doePr, doeSp];

export type { Fonte, OpcoesColeta, OportunidadeColetada, PeriodoColeta, ResultadoColeta } from "./tipos";
