import { describe, expect, it } from "vitest";
import { amp, lerMateria, lerPaginaBusca, montarUrlBusca, municipioDaEntidade } from "@/lib/fontes/amp";

const card = (codigo: string, titulo: string, entidade: string, data: string) => `
<li class="materia-card">
  <h2 class="materia-card__titulo"><a href="/amp/materia/${codigo}">${titulo}</a></h2>
  <p class="materia-card__origem">
    <span class="materia-card__entidade">${entidade}</span> •
    <span class="materia-card__orgao">DEPARTAMENTO DE RECURSOS HUMANOS</span></p>
  <dl class="materia-card__dados">
    <div><dt>Circulação</dt><dd>${data}</dd></div>
    <div><dt>Edição</dt><dd>3661</dd></div>
    <div><dt>Código identificador</dt><dd><code>${codigo}</code></dd></div></dl>
</li>`;

const paginaBusca = `<ul class="lista-materias">
${card("AAAA1111", "EDITAL DE ABERTURA Nº 01/2026 - CONCURSO PÚBLICO", "Prefeitura Municipal de Sengés", "19/11/2026")}
${card("BBBB2222", "DECRETO Nº 23951/2026", "Prefeitura Municipal de Dois Vizinhos", "17/11/2026")}
</ul>`;

const materia = (corpo: string) =>
  `<html><body><header>ESTADO DO PARANÁ</header><div id="materia" class="documento__corpo materia">${corpo}<script>x()</script></div></body></html>`;

describe("AMP", () => {
  it("monta a URL de busca com os campos do formulário", () => {
    const u = new URL(montarUrlBusca({ titulo: "concurso" }, { desde: "2026-11-17", ate: "2026-11-20" }, 2));
    expect(u.pathname).toBe("/amp/pesquisar");
    expect(u.searchParams.get("busca_avancada[titulo]")).toBe("concurso");
    expect(u.searchParams.get("busca_avancada[dataInicio]")).toBe("2026-11-17");
    expect(u.searchParams.get("busca_avancada[pagina]")).toBe("2");
  });

  it("lê os cards da página de busca", () => {
    const itens = lerPaginaBusca(paginaBusca);
    expect(itens).toEqual([
      { codigo: "AAAA1111", titulo: "EDITAL DE ABERTURA Nº 01/2026 - CONCURSO PÚBLICO", entidade: "Prefeitura Municipal de Sengés", data: "2026-11-19" },
      { codigo: "BBBB2222", titulo: "DECRETO Nº 23951/2026", entidade: "Prefeitura Municipal de Dois Vizinhos", data: "2026-11-17" },
    ]);
  });

  it("extrai só o corpo da matéria", () => {
    expect(lerMateria(materia("Texto   do ato"))).toBe("Texto do ato");
  });

  it("extrai o município da entidade", () => {
    expect(municipioDaEntidade("Prefeitura Municipal de Terra Roxa")).toBe("Terra Roxa");
    expect(municipioDaEntidade("Município de Chopinzinho")).toBe("Chopinzinho");
    expect(municipioDaEntidade("Consórcio Intermunicipal de Saúde")).toBeNull();
  });

  it("coleta: aprova edital de abertura com TI e rejeita nomeação", async () => {
    const fakeFetch = (async (url: string) => {
      if (url.includes("/pesquisar")) {
        // Só a 1ª consulta devolve resultados.
        return new Response(url.includes("titulo%5D=concurso") ? paginaBusca : "<ul></ul>");
      }
      if (url.endsWith("AAAA1111")) {
        return new Response(
          materia(
            "O Prefeito torna pública a abertura de inscrições do Concurso Público 001/2026. Cargos: Guarda Municipal – 5 vagas; Técnico em Informática – 1 vaga.",
          ),
        );
      }
      return new Response(materia("NOMEIA candidatos aprovados no Concurso 003/2022 para o cargo de Técnico em Informática."));
    }) as unknown as typeof fetch;

    const { itens } = await amp.coletar({ desde: "2026-11-17", ate: "2026-11-20" }, { fetch: fakeFetch });
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({
      fonte: "amp",
      idExterno: "AAAA1111",
      municipio: "Sengés",
      tipo: "concurso",
      dataPublicacao: "2026-11-19",
      termosTi: ["tecnico em informatica"],
    });
  });
});

describe("AMP: robustez", () => {
  const periodo = { desde: "2026-11-17", ate: "2026-11-20" };
  const abertura = materia(
    "Torna pública a abertura de inscrições do Concurso Público 001/2026. Cargo: Técnico em Informática – 1 vaga.",
  );

  it("uma consulta com erro vira aviso; as outras seguem", async () => {
    const fakeFetch = (async (url: string) => {
      if (url.includes("/pesquisar")) {
        if (url.includes("analista+de+sistemas")) return new Response("fora do ar", { status: 503 });
        return new Response(url.includes("titulo%5D=concurso") ? paginaBusca : "<ul></ul>");
      }
      return new Response(abertura);
    }) as unknown as typeof fetch;
    const { itens, avisos } = await amp.coletar(periodo, { fetch: fakeFetch });
    expect(itens.map((i) => i.idExterno)).toContain("AAAA1111");
    expect(avisos.join()).toContain("HTTP 503");
  });

  it("todas as consultas com erro: a fonte falha", async () => {
    const fakeFetch = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    await expect(amp.coletar(periodo, { fetch: fakeFetch })).rejects.toThrow(/503/);
  });

  it("não baixa matérias de nomeação/convocação e usa o fim do período se faltar data", async () => {
    const baixadas: string[] = [];
    const busca = `<ul>${card("CONV0001", "EDITAL DE CONVOCAÇÃO Nº 12/2026", "PREFEITURA MUNICIPAL DE TERRA ROXA", "19/11/2026")}${card(
      "SEMDATA1",
      "EDITAL DE ABERTURA - TESTE SELETIVO",
      "PREFEITURA MUNICIPAL DE TERRA ROXA",
      "",
    )}</ul>`;
    const fakeFetch = (async (url: string) => {
      if (url.includes("/pesquisar")) return new Response(url.includes("titulo%5D=concurso") ? busca : "<ul></ul>");
      baixadas.push(url.split("/").pop()!);
      return new Response(abertura);
    }) as unknown as typeof fetch;
    const { itens } = await amp.coletar(periodo, { fetch: fakeFetch });
    expect(baixadas).toEqual(["SEMDATA1"]);
    expect(itens[0]).toMatchObject({ dataPublicacao: "2026-11-20", municipio: "Terra Roxa" });
  });

  it("prazo esgotado: devolve vazio marcado como interrompido", async () => {
    const fakeFetch = (async () => new Response(paginaBusca)) as unknown as typeof fetch;
    const r = await amp.coletar(periodo, { fetch: fakeFetch, prazo: Date.now() - 1 });
    expect(r).toEqual({ itens: [], avisos: [], interrompida: true });
  });
});

describe("AMP: texto da matéria", () => {
  it("separa blocos vizinhos e não duplica o título", async () => {
    const { comTitulo } = await import("@/lib/fontes/amp");
    const texto = lerMateria(materia("<p>SECRETARIA DE FINANÇAS</p><p>EDITAL 187/2026</p>linha<br>outra"));
    expect(texto).toBe("SECRETARIA DE FINANÇAS EDITAL 187/2026 linha outra");
    expect(comTitulo("EDITAL 187/2026", texto)).toBe(texto);
    expect(comTitulo("DECRETO 5/2026", texto)).toBe(`DECRETO 5/2026. ${texto}`);
  });
});
