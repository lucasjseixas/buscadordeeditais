import { describe, expect, it } from "vitest";
import { classificarPrevisao } from "@/lib/previsao";

// Casos reais (resumidos) que antes eram descartados como falsos positivos de "abertura".
describe("classificarPrevisao: sinais reais", () => {
  it("comissão de estudos do concurso (Osasco/SP)", () => {
    const r = classificarPrevisao(
      "PORTARIA Nº 10045/2026 - Institui comissão de estudos, fiscalização e acompanhamento de concurso público para preenchimento de vagas de cargo público de provimento efetivo. Art. 1º Instituir a Comissão de Estudos para realização dos estudos, planejamento e elaboração de Concurso Público para os cargos de Agente Fiscal de Meio Ambiente, Bibliotecário.",
    );
    expect(r?.sinal).toBe("comissao");
    expect(r?.tipo).toBe("concurso");
  });

  it("contratação da banca por licitação (União Paulista/SP)", () => {
    const r = classificarPrevisao(
      "EDITAL DE LICITAÇÃO. 4.2.4.1.1. O(s) atestado(s) deverá(ão) estar em nome da empresa proponente e indicar a execução dos serviços de organização, elaboração e realização de concurso público para provimento de cargos do quadro efetivo, compatível com o objeto desta licitação.",
    );
    expect(r?.sinal).toBe("banca");
  });

  it("contratação de instituição sem fins lucrativos (Castro/PR)", () => {
    const r = classificarPrevisao(
      "Contratação de instituição brasileira sem fins lucrativos para a prestação de serviços técnicos especializados de planejamento, organização e realização de concurso público de provas objetivas e avaliação de títulos.",
    );
    expect(r?.sinal).toBe("banca");
  });

  it("autorização", () => {
    expect(classificarPrevisao("DECRETO Nº 50/2026. Autoriza a realização de concurso público para o provimento de cargos efetivos da Prefeitura.")?.sinal).toBe(
      "autorizacao",
    );
  });
});

describe("classificarPrevisao: não é previsão", () => {
  it("o próprio edital de abertura, que cita a empresa organizadora", () => {
    expect(
      classificarPrevisao(
        "EDITAL DE ABERTURA Nº 01/2026 – CONCURSO PÚBLICO. Torna pública a abertura de inscrições do concurso público, cuja organização e realização ficará a cargo da empresa especializada X, contratada.",
      ),
    ).toBeNull();
  });

  it("aditivo de contrato de concurso já realizado", () => {
    expect(
      classificarPrevisao("EXTRATO DO 1º TERMO ADITIVO ao contrato de prestação de serviços de organização e realização de concurso público. Objeto: prorrogação de prazo."),
    ).toBeNull();
  });

  it("resultado divulgado pela comissão organizadora", () => {
    expect(
      classificarPrevisao("A Comissão Organizadora, nomeada pela Portaria 10/2026, divulga o resultado final do Concurso Público 01/2026."),
    ).toBeNull();
  });

  it("concurso cultural / modalidade concurso sem relação com cargos", () => {
    expect(classificarPrevisao("Aviso de licitação na modalidade concurso para escolha do melhor projeto arquitetônico da praça.")).toBeNull();
  });
});

describe("classificarObjetoContratacao (PNCP, casos reais PR nov/2026)", async () => {
  const { classificarObjetoContratacao } = await import("@/lib/previsao");
  it.each([
    ["CONTRATACAO DE INSTITUICAO ESPECIALIZADA PARA A ORGANIZACAO PLANEJAMENTO EXECUCAO E OPERACIONALIZACAO DE CONCURSO PUBLICO DO MUNICIPIO DE CAMPO BONITO PR.", "concurso"],
    ["Contratação de empresa especializada para o planejamento, organização, elaboração, operacionalização e execução integral de Processo Seletivo Simplificado – PSS do CIMVAP", "processo_seletivo"],
    ["CONTRATAÇÃO DE PESSOA JURÍDICA SEM FINS LUCRATIVOS, ESPECIALIZADA NA ELABORAÇÃO, ORGANIZAÇÃO E EXECUÇÃO DE PROCESSO SELETIVO SIMPLIFICADO - PSS", "processo_seletivo"],
    ["Serviços técnicos especializados para realização e condução de todo certame de concurso público para provimento dos cargos do quadro de pessoal da Prefeitura de Telêmaco Borba", "concurso"],
  ])("aprova: %s", (objeto, tipo) => {
    expect(classificarObjetoContratacao(objeto)).toMatchObject({ sinal: "banca", tipo });
  });

  it.each([
    "Formação de Ata de Registro de Preços para aquisição de bolsas de colostomia, conforme o certame",
    "Registro de Preços para a aquisição de medicamentos remanescentes (itens desertos e fracassados no certame original)",
    "Primeiro termo aditivo de prorrogação do contrato de organização e realização de concurso público",
  ])("rejeita: %s", (objeto) => {
    expect(classificarObjetoContratacao(objeto)).toBeNull();
  });
});

describe("classificarPrevisao: falsos positivos reais da AMP (nov/2026)", () => {
  it.each([
    ["edital de abertura de PSS (Chopinzinho)", "GABINETE DO PREFEITO - EDITAL 191/2026 - ABERTURA PSS PROFESSOR ED. FÍSICA. Para seleção e contratação temporária. A organização e realização do processo seletivo cabe à comissão especial nomeada."],
    ["edital de PSS que 'torna pública a realização' (Rio Negro)", "DEPARTAMENTO ADMINISTRATIVO - EDITAL N.º 123/2026 PROCESSO SELETIVO SIMPLIFICADO PARA CONTRATAÇÃO EMERGENCIAL. A Prefeitura, através da Comissão Organizadora designada pela Portaria nº 1159, torna pública a realização do Processo Seletivo Simplificado."],
    ["regimento interno da Câmara (Saudade do Iguaçu)", "CÂMARA MUNICIPAL - RESOLUÇÃO Nº 06/2026. Promulga o seguinte REGIMENTO INTERNO. Art. 30. Compete ao Presidente: IX. determinar a realização de concurso público para provimento dos cargos do Quadro da Câmara e designar a banca examinadora; autorizar despesas dependentes ou não de licitação."],
  ])("rejeita %s", (_nome, texto) => {
    expect(classificarPrevisao(texto)).toBeNull();
  });

  it.each([
    ["extrato de contrato da banca (Paiçandu)", "EXTRATO DE CONTRATO. CONTRATANTE: PREFEITURA MUNICIPAL DE PAIÇANDU. CONTRATADO: INSTITUTO UNICAMPO. OBJETO: Contratação para planejamento, organização, coordenação e execução dos serviços técnicos e operacionais necessários à realização de concurso público.", "banca"],
    ["decreto que autoriza PSS e nomeia comissão (Palmeira)", "DECRETO Nº 19.752 - AUTORIZA A REALIZAÇÃO DE PROCESSO SELETIVO SIMPLIFICADO - PSS E NOMEIA COMISSÃO ESPECIAL.", "autorizacao"],
    ["decreto que constitui comissão de PSS (Mandaguari)", "DECRETO Nº 550/2026 - CONSTITUI A COMISSÃO ESPECIAL DO PROCESSO SELETIVO SIMPLIFICADO PARA CONTRATAÇÃO DE ENFERMEIRO.", "comissao"],
  ])("aprova %s", (_nome, texto, sinal) => {
    expect(classificarPrevisao(texto)?.sinal).toBe(sinal);
  });
});

it("decreto que cita a Lei Orgânica no preâmbulo continua valendo (Palmeira)", () => {
  expect(
    classificarPrevisao(
      "SECRETARIA MUNICIPAL DE ASSISTÊNCIA SOCIAL - DECRETO Nº 19.752 - AUTORIZA A REALIZAÇÃO DE PROCESSO SELETIVO SIMPLIFICADO - PSS E NOMEIA COMISSÃO ESPECIAL. O PREFEITO, no uso de suas atribuições que lhe confere a Lei Orgânica do Município, com fulcro na Lei Municipal n° 5.245, DECRETA.",
    )?.sinal,
  ).toBe("autorizacao");
});
