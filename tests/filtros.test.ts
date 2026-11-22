import { describe, expect, it } from "vitest";
import { lerFiltros, urlPagina } from "@/lib/filtros";
import { nomeMunicipio } from "@/lib/fontes/util";

describe("lerFiltros", () => {
  it("lê filtros válidos", () => {
    expect(lerFiltros({ q: " programador ", municipio: "Curitiba", tipo: "concurso", dias: "30", pagina: "2" })).toEqual({
      q: "programador",
      municipio: "Curitiba",
      tipo: "concurso",
      dias: 30,
      pagina: 2,
    });
  });

  it("ignora valores que quebravam a consulta SQL", () => {
    for (const ruim of ["Infinity", "-3", "1e9", "2.5", "abc", "0", "99999999"]) {
      const f = lerFiltros({ dias: ruim, pagina: ruim });
      expect(f.dias).toBeUndefined();
      expect(f.pagina).toBe(1);
    }
  });

  it("aceita só as opções de dias da tela e os tipos conhecidos", () => {
    expect(lerFiltros({ dias: "8" }).dias).toBeUndefined();
    expect(lerFiltros({ tipo: "x" }).tipo).toBeUndefined();
  });

  it("usa o primeiro valor quando o parâmetro se repete", () => {
    expect(lerFiltros({ q: ["a", "b"] }).q).toBe("a");
  });
});

describe("urlPagina", () => {
  it("mantém os filtros e omite pagina=1", () => {
    expect(urlPagina({ q: "ti", dias: 7, pagina: 3 }, 1)).toBe("/?q=ti&dias=7");
    expect(urlPagina({ tipo: "concurso" }, 2)).toBe("/?tipo=concurso&pagina=2");
    expect(urlPagina({}, 1)).toBe("/");
  });
});

describe("nomeMunicipio", () => {
  it("padroniza nomes em maiúsculas", () => {
    expect(nomeMunicipio("TERRA ROXA")).toBe("Terra Roxa");
    expect(nomeMunicipio("SÃO JOSÉ DOS PINHAIS")).toBe("São José dos Pinhais");
    expect(nomeMunicipio("PÉROLA D'OESTE")).toBe("Pérola d'Oeste");
  });

  it("mantém nomes que já têm maiúsculas e minúsculas", () => {
    expect(nomeMunicipio("Pérola d'Oeste")).toBe("Pérola d'Oeste");
    expect(nomeMunicipio("  Curitiba ")).toBe("Curitiba");
    expect(nomeMunicipio("")).toBeNull();
    expect(nomeMunicipio(undefined)).toBeNull();
  });
});

describe("filtro de área", () => {
  it("aceita só áreas conhecidas e mantém na URL", async () => {
    const { lerFiltros, urlPagina } = await import("@/lib/filtros");
    expect(lerFiltros({ area: "ambiental" }).area).toBe("ambiental");
    expect(lerFiltros({ area: "toString" }).area).toBeUndefined();
    expect(urlPagina({ area: "ti" }, 2)).toBe("/?area=ti&pagina=2");
  });
});

describe("filtro de estado", () => {
  it("aceita PR/SP (sem diferenciar maiúsculas) e ignora outros", async () => {
    const { lerFiltros, urlPagina } = await import("@/lib/filtros");
    expect(lerFiltros({ uf: "sp" }).uf).toBe("SP");
    expect(lerFiltros({ uf: "RJ" }).uf).toBeUndefined();
    expect(urlPagina({ uf: "PR", area: "ti" }, 1)).toBe("/?area=ti&uf=PR");
  });
});
