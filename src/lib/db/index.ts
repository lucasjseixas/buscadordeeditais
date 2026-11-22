import { drizzle as drizzlePg, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { SQL_CRIAR_SCHEMA } from "./schema";

/**
 * Conexão com o banco.
 * - Com DATABASE_URL (produção, ex.: Neon ou Supabase): usa Postgres de verdade.
 * - Sem DATABASE_URL (desenvolvimento): usa PGlite, um Postgres embutido que
 *   grava em ./.data/pglite. Não precisa instalar nada.
 */
export type Db = PostgresJsDatabase<typeof schema>;

type Estado = { db: Db; executarSql: (sql: string) => Promise<void> };

const globalDb = globalThis as unknown as { __buscadorDb?: Promise<Estado>; __buscadorSchema?: Promise<void> };

async function criar(): Promise<Estado> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const postgres = (await import("postgres")).default;
    // prepare: false — o pooler em modo transação (Supabase porta 6543, Neon -pooler)
    // não suporta prepared statements.
    const cliente = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
    return {
      db: drizzlePg(cliente, { schema }),
      executarSql: async (sql) => {
        await cliente.unsafe(sql);
      },
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  // PGLITE_DIR=memory:// cria um banco só em memória (usado nos testes).
  const pasta = process.env.PGLITE_DIR ?? "./.data/pglite";
  if (!pasta.startsWith("memory://")) {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(pasta, { recursive: true });
    await travarPasta(pasta);
  }
  const cliente = new PGlite(pasta);
  return {
    // A API de consultas do Drizzle é a mesma nos dois drivers.
    db: drizzlePglite(cliente, { schema }) as unknown as Db,
    executarSql: async (sql) => {
      await cliente.exec(sql);
    },
  };
}

/**
 * O PGlite guarda o banco em memória e grava na pasta: dois processos com a
 * mesma pasta (ex.: `npm run dev` + `npm run coletar`) não veem os dados um do
 * outro e podem sobrescrever o arquivo. Esta trava impede isso com uma
 * mensagem clara. Uma trava de processo que já morreu é ignorada.
 */
async function travarPasta(pasta: string): Promise<void> {
  const { readFileSync, writeFileSync, rmSync } = await import("node:fs");
  const { join } = await import("node:path");
  const arquivo = join(pasta, "buscador.lock");
  let dono: number | null = null;
  try {
    dono = Number(readFileSync(arquivo, "utf8")) || null;
  } catch {
    // sem trava
  }
  if (dono && dono !== process.pid && processoVivo(dono)) {
    throw new Error(
      `O banco local (${pasta}) já está aberto pelo processo ${dono}. O PGlite não aceita dois processos ao mesmo tempo. ` +
        `Pare o outro processo (ex.: npm run dev) ou, com o servidor rodando, use a rota /api/cron/coletar.`,
    );
  }
  writeFileSync(arquivo, String(process.pid));
  process.once("exit", () => {
    try {
      if (Number(readFileSync(arquivo, "utf8")) === process.pid) rmSync(arquivo);
    } catch {
      // já removida
    }
  });
}

function processoVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: existe, mas é de outro usuário.
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Retorna o banco já com as tabelas criadas. */
export async function obterDb(): Promise<Db> {
  try {
    globalDb.__buscadorDb ??= criar();
    const estado = await globalDb.__buscadorDb;
    globalDb.__buscadorSchema ??= estado.executarSql(SQL_CRIAR_SCHEMA);
    await globalDb.__buscadorSchema;
    return estado.db;
  } catch (e) {
    // Não guarda a falha: a próxima requisição tenta conectar de novo
    // (senão um banco fora do ar por um instante derrubaria o app até reiniciar).
    globalDb.__buscadorDb = undefined;
    globalDb.__buscadorSchema = undefined;
    throw e;
  }
}
