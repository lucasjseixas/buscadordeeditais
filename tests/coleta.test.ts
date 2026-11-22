/**
 * Integração: coleta → banco (PGlite em memória) → busca.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { executarColeta } from "@/lib/coleta";
import { buscarOportunidades, listarMunicipios, ultimasColetas } from "@/lib/busca";
import { obterDb } from "@/lib/db";
import { coletas } from "@/lib/db/schema";
import type { Fonte, OportunidadeColetada } from "@/lib/fontes";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;

const item = (id: string, extra: Partial<OportunidadeColetada> = {}): OportunidadeColetada => ({
  fonte: "teste",
  idExterno: id,
  titulo: `Concurso público com vagas de TI em Curitiba ${id}`,
  tipo: "concurso",
  orgao: "Prefeitura de Curitiba",
  municipio: "Curitiba",
  uf: "PR",
  codigoIbge: "4106902",
  dataPublicacao: "2026-11-18",
  url: `https://exemplo/${id}`,
  trecho: "Edital de abertura para Analista de Sistemas",
  termosTi: ["analista de sistemas"],
  ...extra,
});

const fonte = (nome: string, coletar: Fonte["coletar"]): Fonte => ({ nome, coletar });
const periodo = { desde: "2026-11-15", ate: "2026-11-18" };

describe("executarColeta + busca", () => {
  beforeAll(async () => {
    await obterDb();
  });

  it("grava, atualiza no upsert e registra o status de cada fonte", async () => {
    const ok = fonte("teste", async () => ({ itens: [item("a"), item("b", { municipio: "Londrina" })], avisos: [], interrompida: false }));
    const quebrada = fonte("quebrada", async () => {
      throw new Error("HTTP 503");
    });
    const r = await executarColeta(periodo, [ok, quebrada]);
    expect(r.map((x) => [x.fonte, x.status])).toEqual([
      ["teste", "ok"],
      ["quebrada", "erro"],
    ]);

    // Segunda coleta: o mesmo item muda de tipo e de data → o upsert atualiza tudo.
    const mudou = fonte("teste", async () => ({
      itens: [item("a", { tipo: "processo_seletivo", dataPublicacao: "2026-11-17" })],
      avisos: ["consulta X: HTTP 503"],
      interrompida: false,
    }));
    const r2 = await executarColeta(periodo, [mudou]);
    expect(r2[0].status).toBe("parcial");

    const { itens, total } = await buscarOportunidades({ q: "analista" });
    expect(total).toBe(2);
    const a = itens.find((i) => i.idExterno === "a")!;
    expect(a.tipo).toBe("processo_seletivo");
    expect(a.dataPublicacao).toBe("2026-11-17");

    // A falha de uma fonte não fica escondida pela execução mais recente da outra.
    const status = Object.fromEntries((await ultimasColetas(["teste", "quebrada"])).map((c) => [c.fonte, c.status]));
    expect(status).toEqual({ teste: "parcial", quebrada: "erro" });
    // Fontes desativadas (fora da lista) não aparecem no status.
    expect(await ultimasColetas(["teste"])).toHaveLength(1);

    expect(await listarMunicipios()).toEqual(["Curitiba", "Londrina"]);
    expect((await buscarOportunidades({ area: "ti" })).total).toBe(2);
    expect((await buscarOportunidades({ area: "ambiental" })).total).toBe(0);
    expect((await buscarOportunidades({ uf: "PR" })).total).toBe(2);
    expect((await buscarOportunidades({ uf: "SP" })).total).toBe(0);
  });

  it("página além do fim mostra a última página", async () => {
    const r = await buscarOportunidades({ pagina: 50 });
    expect(r.pagina).toBe(r.totalPaginas);
    expect(r.itens.length).toBeGreaterThan(0);
  });

  it("filtra por tipo e município", async () => {
    expect((await buscarOportunidades({ tipo: "concurso" })).itens.map((i) => i.idExterno)).toEqual(["b"]);
    expect((await buscarOportunidades({ municipio: "Londrina" })).total).toBe(1);
  });

  it("prazo esgotado: não inicia as fontes seguintes", async () => {
    let chamou = false;
    const r = await executarColeta(periodo, [
      fonte("tarde", async () => {
        chamou = true;
        return { itens: [], avisos: [], interrompida: false };
      }),
    ], { prazo: Date.now() - 1 });
    expect(chamou).toBe(false);
    expect(r[0].status).toBe("erro");
  });

  it("marca como erro execuções travadas em 'executando'", async () => {
    const db = await obterDb();
    await db.insert(coletas).values({ fonte: "travada", status: "executando", iniciadoEm: sql`now() - interval '2 hours'` });
    await executarColeta(periodo, []);
    const travada = (await ultimasColetas(["travada"])).find((c) => c.fonte === "travada");
    expect(travada?.status).toBe("erro");
  });
});
