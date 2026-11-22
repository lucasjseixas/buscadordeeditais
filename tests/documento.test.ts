import { describe, expect, it } from "vitest";
import { classificarDocumento } from "@/lib/ti";
import { converterGazetteTextoCompleto } from "@/lib/fontes/querido-diario";

const ruido = "DECRETO Nº 100/2026. Dispõe sobre crédito adicional e dotações orçamentárias. ".repeat(40);

describe("classificarDocumento (texto completo do diário)", () => {
  it("aprova edital de abertura com cargo de TI na tabela de cargos", () => {
    const texto =
      ruido +
      "EDITAL DE ABERTURA Nº 01/2026 — CONCURSO PÚBLICO. O Prefeito Municipal torna pública a abertura de inscrições " +
      "para provimento dos cargos abaixo. Quadro de vagas: Agente Administrativo – 3 vagas; Técnico em Informática – 1 vaga; " +
      "Enfermeiro – 2 vagas. " +
      ruido;
    const r = classificarDocumento(texto);
    expect(r?.tipo).toBe("concurso");
    expect(r?.termosTi).toContain("tecnico em informatica");
    expect(r?.trecho).toContain("Técnico em Informática");
  });

  it("rejeita nomeação de aprovados em concurso antigo (caso Pinhais)", () => {
    const texto =
      ruido +
      "DECRETO Nº 812/2026. NOMEIA candidatos aprovados no Concurso Público 003/2022, conforme edital de abertura 001/2022, " +
      "para o cargo de Técnico em Informática. " +
      ruido;
    expect(classificarDocumento(texto)).toBeNull();
  });

  it("rejeita abertura de concurso sem cargo de TI", () => {
    const texto = ruido + "EDITAL DE ABERTURA — CONCURSO PÚBLICO para Professor e Enfermeiro, 5 vagas. " + ruido;
    expect(classificarDocumento(texto)).toBeNull();
  });

  it("rejeita plano de contratações que cita realização de concurso (caso Palmeira/AMP)", () => {
    const texto =
      ruido +
      "PLANO ANUAL DE CONTRATAÇÕES. CONTRATAÇÃO DE EMPRESA PARA A REALIZAÇÃO DE CONCURSO PÚBLICO CONTRATAÇÃO X X DISPENSA. " +
      "OUTROS SERVIÇOS DE TERCEIROS – PESSOA JURÍDICA R$ 50.000,00. Cargo: SERVIÇOS DE TECNOLOGIA DA INFORMAÇÃO E COMUNICAÇÃO R$ 1.500,00. " +
      ruido;
    expect(classificarDocumento(texto)).toBeNull();
  });

  it("aprova PSS com instrutor de informática (caso Mandaguari/AMP)", () => {
    const texto =
      ruido +
      "EDITAL Nº 344/2026. REALIZAÇÃO DE PROCESSO SELETIVO SIMPLIFICADO – PSS PARA A CONTRATAÇÃO TEMPORÁRIA. CARGO: PROFESSOR, INSTRUTOR DE INFORMÁTICA, MONITOR." +
      ruido;
    expect(classificarDocumento(texto)?.termosTi).toEqual(["instrutor de informatica"]);
  });

  it("rejeita lista de servidores sem edital (caso Curitiba)", () => {
    const texto = ruido + "Relação de servidores: JOÃO – PROGRAMADOR; MARIA – OPERADOR DE COMPUTADOR. " + ruido;
    expect(classificarDocumento(texto)).toBeNull();
  });
});

describe("converterGazetteTextoCompleto", () => {
  it("baixa o txt do diário do PR e monta a oportunidade", async () => {
    const fakeFetch = (async () =>
      new Response(
        "EDITAL DE ABERTURA Nº 02/2026 — PROCESSO SELETIVO SIMPLIFICADO. Torna pública a abertura de inscrições para Analista de Sistemas, 1 vaga.",
      )) as unknown as typeof fetch;
    const op = await converterGazetteTextoCompleto(
      {
        territory_id: "4119152",
        territory_name: "Pinhais",
        state_code: "PR",
        date: "2026-11-10",
        url: "https://exemplo/pinhais.pdf",
        txt_url: "https://exemplo/pinhais.txt",
      },
      fakeFetch,
    );
    expect(op?.tipo).toBe("processo_seletivo");
    expect(op?.termosTi).toEqual(["analista de sistemas"]);
  });
});

describe("classificarDocumento: menções próximas", () => {
  it("nomeação logo antes não esconde uma abertura no mesmo trecho", () => {
    const texto =
      ruido +
      "DECRETO 10/2026. NOMEIA aprovados do concurso, conforme edital de abertura 001/2022. " +
      "x ".repeat(150) +
      "EDITAL 05/2026. Torna pública a abertura de inscrições do Concurso Público para Analista de Sistemas, 1 vaga. " +
      ruido;
    expect(classificarDocumento(texto)?.termosTi).toEqual(["analista de sistemas"]);
  });
});

describe("classificarMateria (um único ato, como na AMP)", () => {
  // Casos reais da AMP, nov/2026, resumidos.
  // Como no edital real, "nomeação" só aparece nas regras gerais, depois do preâmbulo.
  const regrasLongas =
    "1. DAS DISPOSIÇÕES PRELIMINARES. O certame será executado pela banca contratada. ".repeat(10) +
    "O candidato autoriza o tratamento de dados para fins de eventual nomeação. ".repeat(40);

  it("aprova edital de abertura com cargo de TI longe do cabeçalho (caso Nova Prata do Iguaçu)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "EDITAL DE ABERTURA Nº 01/2026 CONCURSO PÚBLICO Nº 01/2026. O Presidente da Câmara Municipal TORNA PÚBLICA a realização de Concurso Público. " +
      regrasLongas +
      "QUADRO DE VAGAS: 202 Auxiliar de Serviços Gerais 40h 01; 203 Técnico em Informática 30h 01 R$ 4.331,62.";
    expect(classificarDocumento(texto)).toBeNull(); // a janela curta não alcança o quadro de vagas
    const r = classificarMateria(texto);
    expect(r).toMatchObject({ tipo: "concurso", termosTi: ["tecnico em informatica"] });
    expect(r?.trecho).toContain("Técnico em Informática");
  });

  it("rejeita ato de resultado que cita o edital de abertura (caso Quitandinha)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "EDITAL Nº 022/2026 CONCURSO PÚBLICO N° 001/2026. O PREFEITO MUNICIPAL, no uso de suas atribuições legais; Considerando o Edital nº 001/2026 de Abertura do Concurso Público; " +
      "Considerando o Edital nº 017/2026 com o resultado preliminar; TORNA PÚBLICO o Resultado do Concurso Público, conforme estabelecido no Edital de Abertura. " +
      regrasLongas +
      "Técnico em Informática: 1º FULANO DE TAL 52,00 APROV.";
    expect(classificarMateria(texto)).toBeNull();
  });

  it("rejeita edital de abertura que só cita informática no conteúdo programático (caso Sapopema)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "EDITAL Nº 127/2026 - ABERTURA PROCESSO SELETIVO SIMPLIFICADO. Torna pública a abertura de inscrições para Professor e Enfermeiro. " +
      regrasLongas +
      "Língua Portuguesa 3,5; Matemática 3,5; Conhecimentos Gerais, informática e atualidades 2,0.";
    expect(classificarMateria(texto)).toBeNull();
  });
});

describe("classificarMateria: falsos positivos reais (AMP, set–out/2026)", () => {
  const regras = "O candidato deverá observar as regras do certame. ".repeat(30);

  it("rejeita resultado parcial de inscrições que cita o edital de abertura (Nossa Senhora das Graças)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "ADMINISTRAÇÃO MUNICIPAL PROCESSO SELETIVO SIMPLIFICADO – PSS 003/2026 EDITAL Nº 03/2026 RESULTADO PARCIAL DAS INSCRIÇÕES. " +
      "Resolve: Divulgar o resultado parcial das inscrições dos candidatos inscritos e deferidos para o emprego público de Analista Ambiental, Motorista. " +
      "ANALISTA AMBIENTAL Nº Inscrição Nome 09 FULANO DE TAL. " +
      "O Formulário de Recurso deve ser entregue conforme a data estipulada no Edital de Abertura nº 01/2026.";
    expect(classificarMateria(texto)).toBeNull();
  });

  it("aprova a abertura do mesmo PSS (Nossa Senhora das Graças, 03/09)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "ADMINISTRAÇÃO MUNICIPAL PROCESSO SELETIVO SIMPLIFICADO – PSS 003/2026 EDITAL Nº 01/2026 ABERTURA. O Município torna pública a abertura de inscrições do " +
      "Processo Seletivo Simplificado para os empregos de Analista Ambiental, Farmacêutico e Motorista. " +
      regras;
    expect(classificarMateria(texto)?.termosTi).toEqual(["analista ambiental"]);
  });

  it("rejeita lei de plano de cargos que cria o cargo (Bom Sucesso do Sul)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "CHEFE DE GABINETE LEI Nº 1.812, DE 24 DE SETEMBRO DE 2026. Dispõe sobre a reorganização do Quadro Permanente de Cargos Efetivos. " +
      "A Câmara Municipal aprovou, e eu, Prefeito Municipal, sanciono a seguinte Lei: " +
      regras +
      "Art. 23. É vedada a realização de concurso público, processo seletivo ou qualquer forma de provimento para cargos em extinção. " +
      "Art. 25. Fica criado o cargo público efetivo de Analista Ambiental.";
    expect(classificarMateria(texto)).toBeNull();
  });

  it("rejeita decreto que prorroga a validade de concurso antigo (Contenda)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "DEPARTAMENTO DE RECURSOS HUMANOS DECRETO Nº 338/2026 SÚMULA: Prorroga Validade de Concurso Público. O Prefeito, considerando o Edital de Abertura nº 01/2024, " +
      "DECRETA: Fica prorrogado por mais 2 anos o Concurso Público 01/2024, cargos: Técnico em Informática, Motorista.";
    expect(classificarMateria(texto)).toBeNull();
  });

  it("'Recursos Humanos' no topo não derruba um edital de abertura", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "DEPARTAMENTO DE RECURSOS HUMANOS EDITAL DE ABERTURA Nº 05/2026 – CONCURSO PÚBLICO. Torna pública a abertura de inscrições para Técnico em Informática, 1 vaga.";
    expect(classificarMateria(texto)?.termosTi).toEqual(["tecnico em informatica"]);
  });

  it("rejeita PSS em que 'informática' só aparece nas atribuições de outros cargos (Cerro Azul)", async () => {
    const { classificarMateria } = await import("@/lib/ti");
    const texto =
      "PROCESSO SELETIVO SIMPLIFICADO – PSS Nº 06/2026 EDITAL DE ABERTURA Nº 01.06/2026. Torna pública a abertura de inscrições. " +
      "CARGO: Cirurgião-Dentista. Atribuições: orientar pacientes; utilizar recursos de informática; executar outras atividades correlatas ao cargo. " +
      "CARGO: Técnico em Radiologia. Atribuições: executar tarefas utilizando-se de equipamentos e programas de informática.";
    expect(classificarMateria(texto)).toBeNull();
  });
});
