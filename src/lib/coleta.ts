import { and, eq, lt, sql } from "drizzle-orm";
import { obterDb } from "@/lib/db";
import { coletas, oportunidades } from "@/lib/db/schema";
import { FONTES, type Fonte, type PeriodoColeta } from "@/lib/fontes";
import { descreverErro } from "@/lib/fontes/util";

export type StatusColeta = "ok" | "parcial" | "erro";

export interface ResultadoFonte {
  fonte: string;
  status: StatusColeta;
  encontradas: number;
  erro?: string;
}

export interface OpcoesExecucao {
  /**
   * Horário limite (Date.now()) compartilhado pelas fontes. Ao atingi-lo, a
   * fonte em andamento grava o que já achou (status "parcial") e as seguintes
   * nem começam. Sem prazo, roda até o fim (uso pelo terminal).
   */
  prazo?: number;
}

/** Execuções "executando" há mais que isso foram mortas no meio (timeout, deploy…). */
const EXECUCAO_TRAVADA_MIN = 20;

/** Data no fuso de Brasília, AAAA-MM-DD, deslocada em `dias`. */
export function dataBrasilia(dias = 0, agora = new Date()): string {
  const d = new Date(agora.getTime() + dias * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

/**
 * Período padrão da coleta diária: os últimos 3 dias. A sobreposição cobre
 * diários publicados com atraso e dias em que a coleta falhou; o upsert
 * evita duplicar o que já foi salvo.
 */
export function periodoPadrao(agora = new Date()): PeriodoColeta {
  return { desde: dataBrasilia(-3, agora), ate: dataBrasilia(0, agora) };
}

/** Roda as fontes e salva o resultado. Uma fonte com erro não impede as outras. */
export async function executarColeta(
  periodo: PeriodoColeta = periodoPadrao(),
  fontes: Fonte[] = FONTES,
  opcoes: OpcoesExecucao = {},
): Promise<ResultadoFonte[]> {
  const db = await obterDb();
  const resultados: ResultadoFonte[] = [];

  await db
    .update(coletas)
    .set({ status: "erro", erro: "interrompida (tempo esgotado ou processo encerrado)", finalizadoEm: sql`now()` })
    .where(
      and(
        eq(coletas.status, "executando"),
        lt(coletas.iniciadoEm, sql.raw(`now() - interval '${EXECUCAO_TRAVADA_MIN} minutes'`)),
      ),
    );

  for (const fonte of fontes) {
    if (opcoes.prazo !== undefined && Date.now() >= opcoes.prazo) {
      resultados.push({ fonte: fonte.nome, status: "erro", encontradas: 0, erro: "não executada: prazo esgotado" });
      continue;
    }

    const [registro] = await db
      .insert(coletas)
      .values({ fonte: fonte.nome, status: "executando" })
      .returning({ id: coletas.id });

    try {
      const { itens, avisos, interrompida } = await fonte.coletar(periodo, { prazo: opcoes.prazo });
      for (const item of itens) {
        await db
          .insert(oportunidades)
          .values(item)
          .onConflictDoUpdate({
            target: [oportunidades.fonte, oportunidades.idExterno],
            set: {
              titulo: item.titulo,
              tipo: item.tipo,
              orgao: item.orgao,
              municipio: item.municipio,
              uf: item.uf,
              codigoIbge: item.codigoIbge,
              dataPublicacao: item.dataPublicacao,
              url: item.url,
              trecho: item.trecho,
              termosTi: item.termosTi,
              sinal: item.sinal ?? null,
              atualizadoEm: sql`now()`,
            },
          });
      }
      const notas = [...(interrompida ? ["prazo esgotado: coleta incompleta"] : []), ...avisos];
      const status: StatusColeta = notas.length ? "parcial" : "ok";
      const erro = notas.length ? notas.join(" | ").slice(0, 2000) : undefined;
      if (erro) console.warn(`[coleta] ${fonte.nome}: ${erro}`);
      await db
        .update(coletas)
        .set({ status, encontradas: itens.length, erro: erro ?? null, finalizadoEm: sql`now()` })
        .where(eq(coletas.id, registro.id));
      resultados.push({ fonte: fonte.nome, status, encontradas: itens.length, erro });
    } catch (e) {
      const erro = descreverErro(e);
      console.error(`[coleta] ${fonte.nome} falhou: ${erro}`);
      await db
        .update(coletas)
        .set({ status: "erro", erro, finalizadoEm: sql`now()` })
        .where(eq(coletas.id, registro.id));
      resultados.push({ fonte: fonte.nome, status: "erro", encontradas: 0, erro });
    }
  }
  return resultados;
}
