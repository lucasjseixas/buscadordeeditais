import { describe, expect, it } from "vitest";
import { converterGazette, montarUrl, queridoDiario } from "@/lib/fontes/querido-diario";

const gazettePR = {
  territory_id: "4106902",
  territory_name: "Curitiba",
  state_code: "PR",
  date: "2026-11-18",
  url: "https://exemplo/curitiba-2026-11-18.pdf",
  excerpts: ["Abertura de <em>concurso público</em> para o cargo de Analista de Sistemas"],
};

describe("Querido Diário", () => {
  it("monta a URL com período e consulta", () => {
    const url = new URL(montarUrl('"concurso público" informática', { desde: "2026-11-16", ate: "2026-11-19" }, 100));
    expect(url.pathname).toBe("/gazettes");
    expect(url.searchParams.get("published_since")).toBe("2026-11-16");
    expect(url.searchParams.get("offset")).toBe("100");
  });

  it("converte diário do PR com concurso de TI", () => {
    const op = converterGazette(gazettePR);
    expect(op?.municipio).toBe("Curitiba");
    expect(op?.termosTi).toEqual(["analista de sistemas"]);
    expect(op?.trecho).not.toContain("<em>");
  });

  it("ignora outros estados", () => {
    expect(converterGazette({ ...gazettePR, state_code: "SC", territory_id: "4205407" })).toBeNull();
  });

  it("coleta e remove duplicados entre consultas", async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ total_gazettes: 1, gazettes: [gazettePR] }))) as unknown as typeof fetch;
    const { itens } = await queridoDiario.coletar({ desde: "2026-11-16", ate: "2026-11-19" }, { fetch: fakeFetch });
    expect(itens).toHaveLength(1);
  });
});

describe("Querido Diário: robustez", () => {
  const periodo = { desde: "2026-11-16", ate: "2026-11-19" };

  it("uma consulta com erro vira aviso; as outras seguem", async () => {
    let n = 0;
    const fakeFetch = (async () => {
      n++;
      if (n === 1) return new Response("{}", { status: 400 });
      return new Response(JSON.stringify({ gazettes: [gazettePR] }));
    }) as unknown as typeof fetch;
    const r = await queridoDiario.coletar(periodo, { fetch: fakeFetch });
    expect(r.itens).toHaveLength(1);
    expect(r.avisos).toHaveLength(1);
  });

  it("API fora do ar em todas as consultas: a fonte falha", async () => {
    const fakeFetch = (async () => new Response("", { status: 400 })) as unknown as typeof fetch;
    await expect(queridoDiario.coletar(periodo, { fetch: fakeFetch })).rejects.toThrow(/HTTP 400/);
  });
});

describe("Querido Diário: estados", () => {
  it("aceita SP e marca a UF", () => {
    const op = converterGazette({ ...gazettePR, state_code: "SP", territory_id: "3509502", territory_name: "Campinas" });
    expect(op).toMatchObject({ uf: "SP", municipio: "Campinas" });
  });

  it("sem state_code, usa o código IBGE", () => {
    expect(converterGazette({ ...gazettePR, state_code: undefined, territory_id: "3550308" })?.uf).toBe("SP");
    expect(converterGazette({ ...gazettePR, state_code: undefined, territory_id: "4106902" })?.uf).toBe("PR");
    expect(converterGazette({ ...gazettePR, state_code: undefined, territory_id: "3304557" })).toBeNull(); // RJ
  });
});

describe("Querido Diário: falsos positivos reais (SP, nov/2026)", () => {
  it("rejeita portaria que institui comissão para planejar concurso (Osasco)", () => {
    const g = {
      ...gazettePR,
      state_code: "SP",
      territory_id: "3534401",
      excerpts: [
        "PORTARIA Nº 10045/2026 - Institui comissão de estudos, fiscalização e acompanhamento de <em>concurso</em> público. Art. 1º Instituir a Comissão para realização dos estudos, planejamento e elaboração de Concurso Público para o(s) cargo(s) efetivo(s) de Agente Fiscal de Meio Ambiente, Bibliotecário.",
      ],
    };
    expect(converterGazette(g)).toBeNull();
  });

  it("rejeita decreto que homologa concurso já realizado (Bragança Paulista)", async () => {
    const { classificarDocumento } = await import("@/lib/ti");
    const ruido = "DECRETO Nº 100/2026. Dispõe sobre crédito adicional. ".repeat(30);
    const texto =
      ruido +
      "DECRETA: Art. 1º Fica homologado o Edital 03/2026 de Concurso Público nº 01/2026, tornando-o formalmente finalizado e pelo prazo de vigência constante no item 13.15 do Edital de Abertura, " +
      "para preenchimento dos empregos de: I – ANALISTA DE TECNOLOGIA DA INFORMAÇÃO; II - ASSISTENTE SOCIAL. " +
      ruido;
    expect(classificarDocumento(texto)).toBeNull();
  });
});

describe("Querido Diário: atos que só CITAM o edital de abertura (SP/PR, set–nov/2026)", () => {
  const sp = (excerpt: string) => ({ ...gazettePR, state_code: "SP", territory_id: "3529005", excerpts: [excerpt] });

  it("nomeação (Marília)", () => {
    expect(
      converterGazette(
        sp("NOMEIA, em caráter efetivo, o candidato FULANO, classificado em 2º lugar, para o cargo de Engenheiro Ambiental, tendo em vista o Concurso Público de que trata o Edital de Abertura nº 04/2022."),
      ),
    ).toBeNull();
  });

  it("desclassificação de candidatos (Campinas)", () => {
    expect(
      converterGazette(
        sp("Comunicamos aos candidatos a sua desclassificação no Concurso Público IMA 001/2026, para o cargo Assistente de Informática, conforme item 19.1.6 do Edital de Abertura do Concurso Público."),
      ),
    ).toBeNull();
  });

  it("horário e local de prova (Paulínia)", () => {
    expect(
      converterGazette(
        sp("TORNA PÚBLICO o EDITAL DE HORÁRIO E LOCAL DE REALIZAÇÃO DA PROVA OBJETIVA do PROCESSO SELETIVO aberto pelo Edital de Abertura nº 001/2026, para as funções de Biólogo e Professor."),
      ),
    ).toBeNull();
  });

  it("aprova edital com abertura clara de inscrições", () => {
    expect(
      converterGazette(
        sp("EDITAL PROCESSO SELETIVO PÚBLICO Nº 01/2026 – ABERTURA DE INSCRIÇÕES. Faz saber que se encontram abertas as inscrições para Técnico em Informática."),
      )?.termosTi,
    ).toEqual(["tecnico em informatica"]);
  });
});

describe("contratação da banca não é abertura (União Paulista/SP, Castro/PR)", () => {
  it("rejeita no diário inteiro", async () => {
    const { classificarDocumento } = await import("@/lib/ti");
    const ruido = "DECRETO Nº 100/2026. Dispõe sobre crédito adicional. ".repeat(30);
    const texto =
      ruido +
      "Contratação de instituição sem fins lucrativos para a prestação de serviços técnicos especializados de planejamento, organização e realização de concurso público " +
      "para os cargos de Analista de Tecnologia da Informação e Engenheiro Ambiental. " +
      ruido;
    expect(classificarDocumento(texto)).toBeNull();
  });
});
