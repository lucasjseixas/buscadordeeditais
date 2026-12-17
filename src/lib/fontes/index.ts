import { amp } from "./amp";
import { doeEs, doePr } from "./doe-pr";
import { dou } from "./dou";
import { doeSp } from "./doe-sp";
import { pncpEs, pncpMs, pncpPr, pncpSp } from "./pncp";
import { queridoDiario } from "./querido-diario";
import type { Fonte } from "./tipos";

/**
 * Fontes ativas. Para adicionar uma nova (ex.: Diário Oficial do Estado,
 * site de uma banca), crie um arquivo nesta pasta que implemente `Fonte`
 * e inclua-o aqui (e um cron em vercel.json).
 *
 * - amp: municípios do Paraná (quase todos publicam lá).
 * - querido-diario: municípios de PR, SP, ES e MS cobertos pelo projeto (240 de SP,
 *   46 do PR, 10 do ES e 14 do MS em dez/2026). A API às vezes fica fora do ar; nesses dias a fonte aparece com
 *   erro na página e o que faltou entra na coleta seguinte (que cobre 3 dias).
 * - pncp-pr / pncp-sp / pncp-es / pncp-ms: só concursos PREVISTOS (contratação da banca), qualquer cargo.
 *   Um por estado porque a API não busca texto: lista todas as contratações.
 * - doe-pr / doe-sp / doe-es: Diários Oficiais dos Estados — órgãos estaduais e
 *   universidades estaduais (UEL, UEM, UEPG, Unioeste… / USP, UNESP, Unicamp); o do
 *   ES traz também o caderno dos municípios capixabas.
 * - dou: Diário Oficial da União (Seção 3) pelo INLABS — universidades e institutos
 *   federais de PR, SP, ES e MS. Precisa de INLABS_EMAIL/INLABS_SENHA; o arquivo
 *   do dia sai às 10h de Brasília, por isso o cron roda depois.
 *
 * Fora da lista:
 * - DOE-MS: a API de busca devolve só ~120 caracteres por ocorrência; ler o
 *   texto exigiria baixar e extrair o PDF do dia.
 */
export const FONTES: Fonte[] = [amp, queridoDiario, pncpPr, pncpSp, pncpEs, pncpMs, doePr, doeSp, doeEs, dou];

export type { Fonte, OpcoesColeta, OportunidadeColetada, PeriodoColeta, ResultadoColeta } from "./tipos";
