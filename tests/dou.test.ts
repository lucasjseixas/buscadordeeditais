import { deflateRawSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { converterAto, diasDoPeriodo, dou, lerXml, lerZip, textoDoAto, ufDaInstituicao } from "@/lib/fontes/dou";

/** Monta um ZIP mínimo (deflate) com os arquivos dados. */
function zip(arquivos: Record<string, string>): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let offset = 0;
  for (const [nome, texto] of Object.entries(arquivos)) {
    const nomeBuf = Buffer.from(nome);
    const dados = deflateRawSync(Buffer.from(texto));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(dados.length, 18);
    local.writeUInt16LE(nomeBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(dados.length, 20);
    central.writeUInt16LE(nomeBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locais.push(local, nomeBuf, dados);
    centrais.push(central, nomeBuf);
    offset += 30 + nomeBuf.length + dados.length;
  }
  const dir = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(Object.keys(arquivos).length, 10);
  fim.writeUInt32LE(dir.length, 12);
  fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...locais, dir, fim]);
}

const artigo = (id: string, categoria: string, titulo: string, texto: string) => `<xml><article id="${id}" idMateria="${id}" artCategory="${categoria}" artType="Edital" pubDate="16/12/2026" pdfPage="http://pesquisa.in.gov.br/imprensa/jsp/visualiza/index.jsp?data=16/12/2026&amp;jornal=530&amp;pagina=55">
  <body><Identifica><![CDATA[${titulo}]]></Identifica><Texto><![CDATA[<p class="identifica">${titulo}</p><p>${texto}</p>]]></Texto></body>
</article></xml>`;

const ABERTURA =
  "O Reitor torna pública a abertura das inscrições para o concurso público de provas e títulos destinado ao provimento " +
  "de cargos de Técnico de Tecnologia da Informação, nível D, conforme segue.";

describe("DOU (INLABS)", () => {
  it("lê os atos do XML", () => {
    const [a] = lerXml(artigo("1", "Ministério da Educação/Instituto Federal de Educação, Ciência e Tecnologia do Paraná", "EDITAL Nº 81", ABERTURA));
    expect(a).toMatchObject({ id: "1", tipo: "Edital", data: "16/12/2026", titulo: "EDITAL Nº 81" });
    expect(a.url).toBe("https://pesquisa.in.gov.br/imprensa/jsp/visualiza/index.jsp?data=16/12/2026&jornal=530&pagina=55");
    expect(textoDoAto(a.html)).toContain("abertura das inscrições");
  });

  it("identifica a UF da instituição, inclusive ES e MS", () => {
    expect(ufDaInstituicao("Ministério da Educação/Universidade Tecnológica Federal do Paraná/Campus Curitiba")).toBe("PR");
    expect(ufDaInstituicao("Ministério da Educação/Fundação Universidade Federal de São Carlos")).toBe("SP");
    expect(ufDaInstituicao("Ministério da Educação/Universidade Federal do Espírito Santo")).toBe("ES");
    expect(ufDaInstituicao("Ministério da Educação/Fundação Universidade Federal da Grande Dourados")).toBe("MS");
    expect(ufDaInstituicao("Ministério da Educação/Universidade Federal do Ceará")).toBeNull();
  });

  it("converte só editais de abertura das instituições cobertas", () => {
    const [ok] = lerXml(artigo("1", "Ministério da Educação/Instituto Federal de Educação, Ciência e Tecnologia do Paraná", "EDITAL Nº 81", ABERTURA));
    const [fora] = lerXml(artigo("2", "Ministério da Educação/Universidade Federal do Ceará", "EDITAL Nº 54", ABERTURA));
    const [resultado] = lerXml(artigo("3", "Ministério da Educação/Universidade Federal do Paraná", "EDITAL DE HOMOLOGAÇÃO DO RESULTADO FINAL", ABERTURA));
    expect(converterAto(ok)).toMatchObject({
      fonte: "dou",
      idExterno: "1",
      uf: "PR",
      orgao: "Instituto Federal de Educação, Ciência e Tecnologia do Paraná",
      tipo: "concurso",
      dataPublicacao: "2026-12-16",
    });
    expect(converterAto(fora)).toBeNull();
    expect(converterAto(resultado)).toBeNull();
  });

  it("lista os dias do período", () => {
    expect(diasDoPeriodo({ desde: "2026-12-30", ate: "2027-01-01" })).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("lê um ZIP com deflate", () => {
    const arquivos = lerZip(zip({ "a.xml": "<xml>á</xml>", "b.jpg": "x" }));
    expect(arquivos.get("a.xml")?.toString("utf8")).toBe("<xml>á</xml>");
    expect([...arquivos.keys()]).toEqual(["a.xml", "b.jpg"]);
  });

  describe("coleta", () => {
    const antes = { ...process.env };
    beforeEach(() => {
      process.env.INLABS_EMAIL = "teste@exemplo.com";
      process.env.INLABS_SENHA = "x";
    });
    afterEach(() => {
      process.env = { ...antes };
    });

    it("entra, baixa o ZIP de cada dia e pula dia sem edição", async () => {
      const pedidas: string[] = [];
      const xml = artigo("1", "Ministério da Educação/Universidade Federal de Mato Grosso do Sul", "EDITAL Nº 5", ABERTURA);
      const fakeFetch = (async (url: string, init?: RequestInit) => {
        pedidas.push(url);
        if (url.endsWith("/logar.php")) {
          return new Response(null, { status: 302, headers: { "Set-Cookie": "inlabs_session_cookie=abc; path=/" } });
        }
        expect((init?.headers as Record<string, string>).Cookie).toBe("inlabs_session_cookie=abc");
        if (url.includes("2026-12-16-DO3.zip")) return new Response(new Uint8Array(zip({ "530_x.xml": xml })), { status: 200 });
        return new Response("<html>sem edição</html>", { status: 200 });
      }) as typeof fetch;

      const r = await dou.coletar({ desde: "2026-12-15", ate: "2026-12-16" }, { fetch: fakeFetch });
      expect(pedidas[0]).toBe("https://inlabs.in.gov.br/logar.php");
      expect(pedidas.filter((u) => u.includes("dl="))).toHaveLength(4); // 2 dias × DO3/DO3E
      expect(r.itens).toHaveLength(1);
      expect(r.itens[0]).toMatchObject({ uf: "MS", idExterno: "1" });
    });

    it("falha com mensagem clara sem credenciais", async () => {
      delete process.env.INLABS_EMAIL;
      await expect(dou.coletar({ desde: "2026-12-16", ate: "2026-12-16" }, { fetch: (async () => new Response("")) as typeof fetch })).rejects.toThrow(
        /INLABS_EMAIL/,
      );
    });
  });
});
