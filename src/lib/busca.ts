import { and, arrayOverlaps, asc, count, desc, eq, gte, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { obterDb } from "@/lib/db";
import { coletas, oportunidades } from "@/lib/db/schema";
import type { FiltrosBusca } from "@/lib/filtros";
import { FONTES } from "@/lib/fontes";
import { termosDaArea } from "@/lib/ti";

export type { FiltrosBusca } from "@/lib/filtros";

export const POR_PAGINA = 20;

/** Mesma expressão do índice oportunidades_busca_v2 (schema.ts): título, órgão, município e trecho. */
const DOCUMENTO = sql`to_tsvector('portuguese', ${oportunidades.titulo} || ' ' || coalesce(${oportunidades.orgao}, '') || ' ' || coalesce(${oportunidades.municipio}, '') || ' ' || ${oportunidades.trecho})`;

export async function buscarOportunidades(filtros: FiltrosBusca) {
  const db = await obterDb();
  // Previstos e editais abertos nunca se misturam (abas separadas).
  const condicoes: SQL[] = [filtros.previstos ? isNotNull(oportunidades.sinal) : isNull(oportunidades.sinal)];
  const q = filtros.q?.trim();
  if (q) condicoes.push(sql`${DOCUMENTO} @@ websearch_to_tsquery('portuguese', ${q})`);
  if (filtros.area) condicoes.push(arrayOverlaps(oportunidades.termosTi, termosDaArea(filtros.area)));
  if (filtros.uf) condicoes.push(eq(oportunidades.uf, filtros.uf));
  if (filtros.municipio) condicoes.push(eq(oportunidades.municipio, filtros.municipio));
  if (filtros.tipo) condicoes.push(eq(oportunidades.tipo, filtros.tipo));
  if (filtros.dias && filtros.dias > 0) {
    condicoes.push(gte(oportunidades.dataPublicacao, sql`current_date - ${filtros.dias}::int`));
  }
  const where = condicoes.length ? and(...condicoes) : undefined;

  const [{ total: bruto }] = await db.select({ total: count() }).from(oportunidades).where(where);
  const total = Number(bruto);
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  // Página além do fim (link antigo, filtro mudou): mostra a última em vez de uma lista vazia.
  const pagina = Math.min(Math.max(1, filtros.pagina ?? 1), totalPaginas);

  const itens = await db
    .select()
    .from(oportunidades)
    .where(where)
    .orderBy(desc(oportunidades.dataPublicacao), desc(oportunidades.id))
    .limit(POR_PAGINA)
    .offset((pagina - 1) * POR_PAGINA);

  return { itens, total, pagina, totalPaginas };
}

/**
 * Municípios com ao menos um item na aba atual (e no estado escolhido, se houver):
 * sem isso a lista oferecia cidades que só têm "previstos" na aba de abertos, e
 * escolher uma delas dava lista vazia.
 */
export async function listarMunicipios(filtros: Pick<FiltrosBusca, "previstos" | "uf"> = {}): Promise<string[]> {
  const db = await obterDb();
  const condicoes: SQL[] = [
    isNotNull(oportunidades.municipio),
    filtros.previstos ? isNotNull(oportunidades.sinal) : isNull(oportunidades.sinal),
  ];
  if (filtros.uf) condicoes.push(eq(oportunidades.uf, filtros.uf));
  const linhas = await db
    .selectDistinct({ municipio: oportunidades.municipio })
    .from(oportunidades)
    .where(and(...condicoes))
    .orderBy(oportunidades.municipio);
  return linhas.map((l) => l.municipio!).filter(Boolean);
}

/**
 * Última execução de CADA fonte ativa (uma fonte com erro não fica escondida
 * pela outra; fontes desativadas não aparecem mais no status).
 */
export async function ultimasColetas(nomes: string[] = FONTES.map((f) => f.nome)) {
  const db = await obterDb();
  return db
    .selectDistinctOn([coletas.fonte])
    .from(coletas)
    .where(inArray(coletas.fonte, nomes))
    .orderBy(asc(coletas.fonte), desc(coletas.iniciadoEm), desc(coletas.id));
}

/** Números da faixa de destaque: editais abertos, previstos, municípios e última atualização. */
export async function resumo() {
  const db = await obterDb();
  const [linha] = await db
    .select({
      abertos: sql<number>`count(*) filter (where ${oportunidades.sinal} is null)`,
      previstos: sql<number>`count(*) filter (where ${oportunidades.sinal} is not null)`,
      municipios: sql<number>`count(distinct ${oportunidades.municipio})`,
    })
    .from(oportunidades);
  const [ultima] = await db
    .select({ quando: sql<Date | null>`max(${coletas.finalizadoEm})` })
    .from(coletas)
    .where(inArray(coletas.status, ["ok", "parcial"]));
  return {
    abertos: Number(linha?.abertos ?? 0),
    previstos: Number(linha?.previstos ?? 0),
    municipios: Number(linha?.municipios ?? 0),
    atualizadoEm: ultima?.quando ? new Date(ultima.quando) : null,
  };
}
