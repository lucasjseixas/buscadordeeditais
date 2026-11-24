import { describe, expect, it } from "vitest";
import { converterPagina, doePr, montarUrlBusca as urlPr, orgaoDoTexto, periodoComAtraso } from "@/lib/fontes/doe-pr";
import { doeSp, montarUrlBusca as urlSp, orgaoDaHierarquia, textoDoConteudo } from "@/lib/fontes/doe-sp";

const ABERTURA =
  "EDITAL Nº 12/2026. A Universidade Estadual de Londrina torna pública a abertura das inscrições para o " +
  "concurso público destinado ao provimento de cargos de Técnico em Informática e Analista de Sistemas, conforme segue.";

describe("DOE-PR", () => {
  it("monta a URL com página, datas e termo", () => {
    expect(urlPr('"concurso público"', { desde: "2026-11-01", ate: "2026-11-24" }, 2)).toBe(
      "https://www.dioe.pr.gov.br/busca/busca/buscar/query/2/di:2026-11-01/df:2026-11-24/?1=1&q=%22concurso%20p%C3%BAblico%22",
    );
  });

  it("recua o início do período para cobrir o atraso do índice", () => {
    const p = periodoComAtraso({ desde: "2026-11-21", ate: "2026-11-24" }, new Date("2026-11-24T12:00:00Z"));
    expect(p).toEqual({ desde: "2026-11-14", ate: "2026-11-24" });
    expect(periodoComAtraso({ desde: "2026-10-01", ate: "2026-10-05" }).desde).toBe("2026-10-01");
  });

  it("acha a universidade estadual no texto", () => {
    expect(orgaoDoTexto("… a Universidade Estadual de Ponta Grossa torna público …", "")).toBe("Universidade Estadual de Ponta Grossa");
    expect(orgaoDoTexto("sem órgão", "pela Universidade Estadual do Oeste do Paraná")).toBe("Universidade Estadual do Oeste do Paraná");
    expect(orgaoDoTexto("nada", "nada")).toBeNull();
  });

  it("converte uma página com edital de abertura", () => {
    const op = converterPagina({ _id: "17483_39", _source: { conteudo: ABERTURA, data: "2026-11-19", pagina: 39, diario_id: 17483 } }, "2026-11-24");
    expect(op).toMatchObject({
      fonte: "doe-pr",
      idExterno: "17483_39",
      uf: "PR",
      orgao: "Universidade Estadual de Londrina",
      dataPublicacao: "2026-11-19",
      url: "https://www.dioe.pr.gov.br/portal/edicoes/download/17483/39",
    });
    expect(op?.termosTi.length).toBeGreaterThan(0);
  });

  it("coleta e não repete a mesma página entre consultas", async () => {
    const corpo = JSON.stringify({
      hits: { total: 1, hits: [{ _id: "1_1", _source: { conteudo: ABERTURA, data: "2026-11-19", pagina: 1, diario_id: 1 } }] },
    });
    const fakeFetch = (async () => new Response(corpo, { status: 200 })) as unknown as typeof fetch;
    const r = await doePr.coletar({ desde: "2026-11-21", ate: "2026-11-24" }, { fetch: fakeFetch });
    expect(r.itens).toHaveLength(1);
  });
});

describe("DOE-SP", () => {
  it("monta a URL de busca com os termos (OU) e o período", () => {
    const u = new URL(urlSp({ desde: "2026-11-21", ate: "2026-11-24" }, 1));
    expect(u.searchParams.get("Terms[0]")).toBe("concurso público");
    expect(u.searchParams.get("Terms[1]")).toBe("processo seletivo");
    expect(u.searchParams.get("FromDate")).toBe("2026-11-21");
    expect(u.searchParams.get("PageNumber")).toBe("1");
  });

  it("extrai texto e órgão", () => {
    expect(textoDoConteudo("<html><head><title>x</title></head><body><p>Abertura</p><p>de inscrições</p></body></html>")).toBe(
      "Abertura de inscrições",
    );
    expect(orgaoDaHierarquia("Executivo > Atos de Gestão e Despesas > Universidade Estadual Paulista > Câmpus")).toBe(
      "Universidade Estadual Paulista",
    );
  });

  it("pula títulos de etapa posterior e classifica o ato", async () => {
    const pedidas: string[] = [];
    const fakeFetch = (async (url: string) => {
      pedidas.push(url);
      if (url.includes("advanced-search")) {
        return Response.json({
          hasNextPage: false,
          items: [
            { id: "a", title: "EDITAL DE ABERTURA Nº 27/2026", slug: "executivo/usp/edital-a", date: "2026-11-23T01:00:00", hierarchy: "Executivo > Atos > Universidade de São Paulo" },
            { id: "b", title: "EDITAL Nº 388/2026 – HOMOLOGAÇÃO DO RESULTADO FINAL", slug: "executivo/unesp/b", date: "2026-11-23T01:00:00" },
          ],
        });
      }
      return Response.json({ id: "a", date: "2026-11-23", secondLevelSectionName: "Universidade de São Paulo", content: `<p>${ABERTURA}</p>` });
    }) as typeof fetch;

    const r = await doeSp.coletar({ desde: "2026-11-21", ate: "2026-11-24" }, { fetch: fakeFetch });
    expect(pedidas.filter((u) => u.includes("/v2/publications/"))).toEqual(["https://do-api-web-search.doe.sp.gov.br/v2/publications/a"]);
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0]).toMatchObject({
      fonte: "doe-sp",
      uf: "SP",
      orgao: "Universidade de São Paulo",
      url: "https://doe.sp.gov.br/executivo/usp/edital-a",
      dataPublicacao: "2026-11-23",
    });
  });
});
