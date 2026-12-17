import { describe, expect, it } from "vitest";
import { converterPagina, doeEs, doePr, montarUrlBusca as urlPr, municipioDoTexto, orgaoDoTexto, periodoComAtraso } from "@/lib/fontes/doe-pr";
import { classificarMateria } from "@/lib/ti";
import { doeSp, montarUrlBusca as urlSp, orgaoDaHierarquia, separarAtos, textoDoConteudo } from "@/lib/fontes/doe-sp";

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

describe("DOE-SP: compilações do Centro Paula Souza", () => {
  const cab = (escola: string, cidade: string) =>
    `GOVERNO DO ESTADO DE SÃO PAULO SECRETARIA DE CIÊNCIA, TECNOLOGIA E INOVAÇÃO CENTRO ESTADUAL DE EDUCAÇÃO TECNOLÓGICA PAULA SOUZA ${escola} – ${cidade} PROCESSO SELETIVO SIMPLIFICADO PARA PROFESSOR DE ENSINO SUPERIOR EDITAL Nº 020/04/2026 – PROCESSO Nº 136.00155320/2026–26 `;
  const compilacao =
    "EDITAL DIVERSOS Nº 05.01, DE 25 DE NOVEMBRO DE 2026. * " +
    cab("FACULDADE DE TECNOLOGIA DE JAHU", "JAÚ") +
    "EDITAL DE ABERTURA DE INSCRIÇÕES O Coordenador torna pública a abertura de inscrições do Processo Seletivo Simplificado " +
    "para o componente curricular Banco de Dados, do curso de Tecnologia em Sistemas para Internet, conforme segue. * " +
    cab("ESCOLA TÉCNICA ESTADUAL DE ITANHAÉM", "ITANHAÉM") +
    "PORTARIA DO SUPERINTENDENTE O Superintendente, com fundamento no Capítulo XI.2 do Edital de Abertura de Inscrições, DESIGNA para compor a " +
    "Comissão do Processo Seletivo para o componente Programação de Computadores os seguintes membros: 1. FULANO.";

  it("separa os atos e tira escola e cidade do cabeçalho", () => {
    const atos = separarAtos(compilacao);
    expect(atos).toHaveLength(2);
    expect(atos[0]).toMatchObject({ escola: "FACULDADE DE TECNOLOGIA DE JAHU", municipio: "Jaú" });
    expect(atos[1].municipio).toBe("Itanhaém");
    expect(separarAtos(ABERTURA)).toEqual([{ texto: ABERTURA, escola: null, municipio: null }]);
  });

  it("aprova só a abertura, não a designação de banca que vem junto", () => {
    const [abertura, portaria] = separarAtos(compilacao);
    expect(classificarMateria(abertura.texto)).not.toBeNull();
    expect(classificarMateria(portaria.texto)).toBeNull();
  });
});

describe("classificador: não é vaga", () => {
  it("barra seleção para curso de especialização ou doutorado", () => {
    const curso =
      "EDITAL Nº 12/2026. PROCESSO SELETIVO PARA PREENCHIMENTO DE VAGAS DO CURSO DE ESPECIALIZAÇÃO EM BIOLOGIA – 2027. " +
      "EDITAL DE ABERTURA DE INSCRIÇÕES. O Instituto torna pública a abertura das inscrições do processo seletivo para biólogo e áreas afins.";
    expect(classificarMateria(curso)).toBeNull();
  });

  it("barra edital de classificação prévia que cita o concurso", () => {
    const t =
      "CONCURSO PÚBLICO Nº 01/2025 EDITAL DE DIVULGAÇÃO DA CLASSIFICAÇÃO PRÉVIA. A Comissão torna pública a classificação prévia " +
      "dos candidatos do concurso público para Analista de Sistemas, conforme o Edital de Abertura de Inscrições.";
    expect(classificarMateria(t)).toBeNull();
  });
});

describe("DIO-ES", () => {
  it("usa a mesma busca do DIOE-PR com outro endereço", () => {
    expect(urlPr('"concurso público"', { desde: "2026-12-01", ate: "2026-12-17" }, 0, "https://ioes.dio.es.gov.br")).toMatch(
      /^https:\/\/ioes\.dio\.es\.gov\.br\/busca\/busca\/buscar\/query\/0\/di:2026-12-01\/df:2026-12-17\//,
    );
  });

  it("tira o município do caderno municipal", () => {
    expect(municipioDoTexto("A PREFEITURA MUNICIPAL DE CONCEIÇÃO DA BARRA torna pública")).toBe("Conceição da Barra");
    expect(municipioDoTexto("O Município de Vila Velha, Estado do Espírito Santo")).toBe("Vila Velha");
    expect(municipioDoTexto("Secretaria de Estado da Educação")).toBeNull();
  });

  it("marca uf ES e usa o nome do município no título", async () => {
    const conteudo =
      "DIÁRIO OFICIAL DOS MUNICÍPIOS CAPIXABAS. EDITAL Nº 01/2026. A Prefeitura Municipal de Linhares torna pública a abertura " +
      "das inscrições para o concurso público destinado ao provimento de cargos de Técnico em Informática, conforme segue.";
    const fakeFetch = (async () =>
      Response.json({ hits: { total: 1, hits: [{ _id: "11738_65", _source: { conteudo, data: "2026-12-17", pagina: 65, diario_id: 11738 } }] } })) as unknown as typeof fetch;
    const r = await doeEs.coletar({ desde: "2026-12-15", ate: "2026-12-17" }, { fetch: fakeFetch });
    expect(r.itens[0]).toMatchObject({
      fonte: "doe-es",
      uf: "ES",
      municipio: "Linhares",
      orgao: "Prefeitura de Linhares",
      url: "https://ioes.dio.es.gov.br/portal/edicoes/download/11738/65",
    });
    expect(r.itens[0].titulo).toContain("em Linhares");
  });
});
