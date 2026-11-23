import { describe, expect, it } from "vitest";
import { classificar, ehOportunidadeTi, normalizar } from "@/lib/ti";

describe("classificar: positivos", () => {
  it("concurso com cargo de TI, ignorando acentos", () => {
    const c = classificar("EDITAL DE ABERTURA DE CONCURSO PÚBLICO Nº 01/2026 — cargo: Técnico em Informática, 2 vagas");
    expect(c.tipo).toBe("concurso");
    expect(c.termosTi).toEqual(["tecnico em informatica"]);
  });

  it("processo seletivo simplificado para analista de sistemas", () => {
    const c = classificar("Processo Seletivo Simplificado para Analista de Sistemas");
    expect(c.tipo).toBe("processo_seletivo");
    expect(c.termosTi).toContain("analista de sistemas");
  });

  it("termo genérico perto de palavra de cargo", () => {
    expect(ehOportunidadeTi("Concurso público: vagas para a área de Tecnologia da Informação, nível superior")).toBe(true);
  });
});

// Falsos positivos reais encontrados na coleta de 20/11/2026.
describe("classificar: falsos positivos reais", () => {
  it("pregão de locação de equipamentos de informática (Curitiba)", () => {
    expect(
      ehOportunidadeTi(
        "adjudico e homologo o Pregão Eletrônico n°: 112/2026, cujo objeto é: 'Contratação de empresa especializada na prestação de serviços de locação de equipamentos de informática seminovos' processo seletivo",
      ),
    ).toBe(false);
  });

  it("sumário do diário sem cargo de TI perto (Campo Largo)", () => {
    const sumario =
      "PORTARIA N° 2980/2026 16 EDITAL DE CONVOCAÇÃO Nº 219/2026 - PROCESSO SELETIVO SIMPLIFICADO Nº 153/2026 17 EDITAL DE CONVOCAÇÃO Nº 220/2026 - CONCURSO PÚBLICO Nº 055/2023 23 DECRETO Nº 464 " +
      "x".repeat(400) +
      " Departamento de Tecnologia da Informação";
    expect(ehOportunidadeTi(sumario)).toBe(false);
  });

  it("extrato de contrato de PSS sem cargo de TI (Campo Mourão)", () => {
    expect(
      ehOportunidadeTi(
        "Considerando a convocação realizada por meio do Edital nº 621/2026 EXTRATO DE CONTRATO DE TRABALHO N° 249/2026 Processo Seletivo Simplificado 001/2026 CONTRATADO: Rosimeire",
      ),
    ).toBe(false);
  });

  it("dotação orçamentária de serviços de TI (Mamborê)", () => {
    expect(
      ehOportunidadeTi(
        "147.000,00 Dotações Orçamentarias Serviços de tecnologia da informação e comunicação - pessoa jurídica 15.000,00 processo seletivo",
      ),
    ).toBe(false);
  });

  it("concurso sem cargo de TI", () => {
    expect(ehOportunidadeTi("Concurso público para professor e enfermeiro")).toBe(false);
  });
});

describe("tituloEtapaPosterior", () => {
  it("identifica títulos de nomeação/convocação/resultado", async () => {
    const { tituloEtapaPosterior } = await import("@/lib/ti");
    expect(tituloEtapaPosterior("EDITAL DE CONVOCAÇÃO Nº 219/2026 - PSS")).toBe(true);
    expect(tituloEtapaPosterior("Resultado final do Concurso 01/2026")).toBe(true);
    expect(tituloEtapaPosterior("EDITAL DE ABERTURA Nº 01/2026 - CONCURSO PÚBLICO")).toBe(false);
    expect(tituloEtapaPosterior("DECRETO Nº 23951/2026")).toBe(false);
  });
});

describe("exibição", () => {
  it("recortar não corta palavras ao meio", async () => {
    const { recortar } = await import("@/lib/ti");
    const texto = "estagio remunerado destina-se aos cursos elencados no quadro";
    expect(recortar(texto, 5, 40)).toBe("… remunerado destina-se aos cursos …");
    expect(recortar(texto, 0, texto.length)).toBe(texto);
  });

  it("rotuloTermo devolve os acentos", async () => {
    const { rotuloTermo } = await import("@/lib/ti");
    expect(rotuloTermo("tecnico em informatica")).toBe("Técnico em informática");
    expect(rotuloTermo("ciencia da computacao")).toBe("Ciência da computação");
    expect(rotuloTermo("analista de ti")).toBe("Analista de TI");
  });
});

describe("área biologia / engenharia ambiental", () => {
  it("aprova concurso para biólogo e engenheiro ambiental e sanitarista", async () => {
    const { classificar, areasDosTermos, tituloOportunidade } = await import("@/lib/ti");
    const c = classificar("EDITAL DE ABERTURA DE CONCURSO PÚBLICO — cargos: Biólogo(a), 1 vaga; Engenheiro Ambiental e Sanitarista, 1 vaga");
    expect(c.termosTi.sort()).toEqual(["biologo", "engenheiro ambiental e sanitarista"]);
    expect(areasDosTermos(c.termosTi)).toEqual(["ambiental"]);
    expect(tituloOportunidade("concurso", c.termosTi, "em Toledo")).toBe(
      "Concurso público com vagas de Biologia/Meio Ambiente em Toledo",
    );
  });

  it("formação genérica perto de palavra de cargo", () => {
    expect(ehOportunidadeTi("Processo seletivo simplificado: vaga de estágio para estudantes de Engenharia Ambiental")).toBe(true);
  });

  it("biologia só no conteúdo programático não conta", () => {
    expect(
      ehOportunidadeTi("Concurso público para Professor. " + "x ".repeat(200) + "Conteúdo: Ciências — noções de biologia e ecologia"),
    ).toBe(false);
  });

  it("título com as duas áreas", async () => {
    const { tituloOportunidade } = await import("@/lib/ti");
    expect(tituloOportunidade("processo_seletivo", ["programador", "biologo"], "em Cascavel")).toBe(
      "Processo seletivo com vagas de TI e Biologia/Meio Ambiente em Cascavel",
    );
  });

  it("cargos de meio ambiente (analista, fiscal, técnico, gestor)", () => {
    const c = classificar(
      "EDITAL DE ABERTURA DE PROCESSO SELETIVO SIMPLIFICADO — vagas: Analista Ambiental 1; Fiscal Ambiental 2; Técnico em Meio Ambiente 1; Gestor Ambiental 1",
    );
    expect(c.termosTi.sort()).toEqual(["analista ambiental", "fiscal ambiental", "gestor ambiental", "tecnico em meio ambiente"]);
  });

  it("'Secretaria de Meio Ambiente' sozinha não conta", () => {
    expect(ehOportunidadeTi("Concurso público para Motorista, lotação na Secretaria Municipal de Meio Ambiente")).toBe(false);
  });
});

describe("marcas de gênero e cargos femininos", () => {
  it.each([
    ["concurso público, cargo: Técnico(a) em Informática - 2 vagas", "tecnico em informatica"],
    ["concurso público, cargo: Engenheiro(a) Ambiental - 1 vaga", "engenheiro ambiental"],
    ["concurso público, cargo: Professor(a) de Biologia", "professor de biologia"],
    ["concurso público, cargo: Biólogo/a", "biologo"],
    ["concurso público, cargo: Engenheira de Software", "engenheira de software"],
    ["processo seletivo, cargo: Técnico em Processamento de Dados", "tecnico em processamento de dados"],
  ])("%s", (texto, termo) => {
    expect(classificar(texto).termosTi).toContain(termo);
  });

  it("normalizar mantém o tamanho do texto", () => {
    const s = "Técnico(a) em Informática / Engenheiro/a";
    expect(normalizar(s)).toHaveLength(s.length);
  });
});

describe("cargos fora das áreas", () => {
  it("digitador não conta como TI", () => {
    expect(classificar("processo seletivo, cargo: Digitador - 3 vagas").termosTi).toEqual([]);
  });
});
