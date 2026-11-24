import { describe, expect, it } from "vitest";
import { dou, lerMateria, lerPaginaBusca, montarUrlBusca, ufDaInstituicao, type ItemBuscaDou } from "@/lib/fontes/dou";

const item = (classPK: string, title: string, hierarchy: string, urlTitle = `edital-${classPK}`): ItemBuscaDou => ({
  classPK,
  urlTitle,
  title,
  pubDate: "23/11/2026",
  hierarchyStr: hierarchy,
  hierarchyList: hierarchy.split("/"),
  score: 0,
  displayDateSortable: "1795402800000",
});

const paginaBusca = (itens: ItemBuscaDou[], totalPages = 1) => `<html><body>
<script id="_br_com_seatecnologia_in_buscadou_BuscaDouPortlet_params" type="application/json">
	${JSON.stringify({ jsonArray: itens })}
</script>
<script>var request = { currentPage : 1, totalPages : ${totalPages}, delta : 50 }</script></body></html>`;

const ato = (corpo: string) =>
  `<html><body><div class="texto-dou"><p class="identifica">EDITAL Nº 81, DE 12 DE NOVEMBRO DE 2026</p>${corpo}</div></body></html>`;

describe("DOU", () => {
  it("monta a URL de busca com período, seção e órgão", () => {
    const u = new URL(montarUrlBusca('"concurso público"', { desde: "2026-11-21", ate: "2026-11-24" }));
    expect(u.pathname).toBe("/consulta/-/buscar/dou");
    expect(u.searchParams.get("q")).toBe('"concurso público"');
    expect(u.searchParams.get("s")).toBe("do3");
    expect(u.searchParams.get("publishFrom")).toBe("21-11-2026");
    expect(u.searchParams.get("publishTo")).toBe("24-11-2026");
    expect(u.searchParams.get("orgPrin")).toBe("Ministério da Educação");
    expect(u.searchParams.has("newPage")).toBe(false);
  });

  it("pagina usando o último item da página anterior", () => {
    const u = new URL(montarUrlBusca("x", { desde: "2026-11-21", ate: "2026-11-24" }, 2, item("99", "t", "a/b")));
    expect(u.searchParams.get("currentPage")).toBe("1");
    expect(u.searchParams.get("newPage")).toBe("2");
    expect(u.searchParams.get("id")).toBe("99");
    expect(u.searchParams.get("displayDate")).toBe("1795402800000");
  });

  it("lê o JSON e o total de páginas", () => {
    const r = lerPaginaBusca(paginaBusca([item("1", "Edital", "Ministério da Educação/Universidade Federal do Paraná")], 3));
    expect(r.totalPaginas).toBe(3);
    expect(r.itens[0].classPK).toBe("1");
  });

  it("identifica a UF da instituição", () => {
    expect(ufDaInstituicao("Ministério da Educação/Universidade Tecnológica Federal do Paraná/Campus Curitiba")).toBe("PR");
    expect(ufDaInstituicao("Ministério da Educação/Instituto Federal de Educação, Ciência e Tecnologia de São Paulo")).toBe("SP");
    expect(ufDaInstituicao("Ministério da Educação/Fundação Universidade Federal de São Carlos")).toBe("SP");
    expect(ufDaInstituicao("Ministério da Educação/Universidade Federal do Ceará")).toBeNull();
  });

  it("extrai o texto do ato", () => {
    expect(lerMateria(ato("<p>Abertura</p><p>das inscrições</p>"))).toBe("EDITAL Nº 81, DE 12 DE NOVEMBRO DE 2026 Abertura das inscrições");
  });

  it("coleta só editais de abertura de instituições de PR/SP", async () => {
    const busca = paginaBusca([
      item("1", "EDITAL Nº 81, DE 12 DE NOVEMBRO DE 2026", "Ministério da Educação/Instituto Federal de Educação, Ciência e Tecnologia do Paraná"),
      item("2", "EDITAL Nº 54/2026", "Ministério da Educação/Universidade Federal do Ceará"),
      item("3", "EDITAL DE HOMOLOGAÇÃO DO RESULTADO FINAL", "Ministério da Educação/Universidade Federal do Paraná"),
    ]);
    const abertura = ato(
      "<p>O Reitor torna pública a abertura das inscrições para o concurso público de provas e títulos " +
        "destinado ao provimento de cargos de Técnico de Tecnologia da Informação, nível D, conforme segue.</p>",
    );
    const pedidas: string[] = [];
    const fakeFetch = (async (url: string) => {
      pedidas.push(url);
      return new Response(url.includes("/buscar/dou") ? busca : abertura, { status: 200 });
    }) as typeof fetch;

    const r = await dou.coletar({ desde: "2026-11-21", ate: "2026-11-24" }, { fetch: fakeFetch });
    const atos = pedidas.filter((u) => u.includes("/web/dou/-/"));
    expect(atos).toEqual(["https://www.in.gov.br/web/dou/-/edital-1"]);
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0]).toMatchObject({
      fonte: "dou",
      idExterno: "1",
      uf: "PR",
      orgao: "Instituto Federal de Educação, Ciência e Tecnologia do Paraná",
      tipo: "concurso",
      dataPublicacao: "2026-11-23",
    });
    expect(r.itens[0].termosTi.length).toBeGreaterThan(0);
  });
});
