import { describe, expect, it } from "vitest";
import { criarFontePncp, montarUrlPncp } from "@/lib/fontes/pncp";

const contratacao = (objeto: string, n: number) => ({
  numeroControlePNCP: `76208867000107-1-${n}/2026`,
  objetoCompra: objeto,
  dataPublicacaoPncp: "2026-11-19T10:00:00",
  anoCompra: 2026,
  sequencialCompra: n,
  orgaoEntidade: { cnpj: "76208867000107", razaoSocial: "MUNICIPIO DE CAMPO LARGO" },
  unidadeOrgao: { municipioNome: "Campo Largo", codigoIbge: "4104204", ufSigla: "PR" },
});

describe("PNCP", () => {
  it("monta a URL da API de consulta", () => {
    const u = new URL(montarUrlPncp("PR", 8, "2026-11-18", "2026-11-21", 2));
    expect(u.pathname).toBe("/api/consulta/v1/contratacoes/publicacao");
    expect(u.searchParams.get("dataInicial")).toBe("20261118");
    expect(u.searchParams.get("uf")).toBe("PR");
    expect(u.searchParams.get("pagina")).toBe("2");
  });

  it("pagina, filtra o objeto e monta o concurso previsto", async () => {
    const urls: string[] = [];
    const fakeFetch = (async (url: string) => {
      urls.push(url);
      const u = new URL(url);
      if (u.searchParams.get("codigoModalidadeContratacao") !== "8") return new Response(null, { status: 204 });
      const pagina = Number(u.searchParams.get("pagina"));
      const data =
        pagina === 1
          ? [contratacao("Aquisição de medicamentos conforme o certame", 1)]
          : [contratacao("Contratação de empresa para organização e execução de concurso público para o Município de Campo Largo", 2)];
      return new Response(JSON.stringify({ data, totalPaginas: 2 }));
    }) as unknown as typeof fetch;
    const r = await criarFontePncp("PR").coletar({ desde: "2026-11-18", ate: "2026-11-21" }, { fetch: fakeFetch });
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0]).toMatchObject({
      fonte: "pncp-pr",
      sinal: "banca",
      tipo: "concurso",
      municipio: "Campo Largo",
      uf: "PR",
      dataPublicacao: "2026-11-19",
      url: "https://pncp.gov.br/app/editais/76208867000107/2026/2",
      titulo: "Concurso público previsto em Campo Largo",
    });
    expect(urls.filter((u) => u.includes("codigoModalidadeContratacao=8"))).toHaveLength(2);
  });

  it("limite de requisições em todas as modalidades: a fonte falha", async () => {
    const fakeFetch = (async () => new Response("<html>Limite</html>", { status: 429 })) as unknown as typeof fetch;
    await expect(criarFontePncp("SP").coletar({ desde: "2026-11-18", ate: "2026-11-21" }, { fetch: fakeFetch })).rejects.toThrow(/429/);
  });
});
