/**
 * Confere os editais ABERTOS já salvos com o classificador atual e lista os que
 * ele não aprovaria mais (resultados, listas de candidatos, seleção de curso,
 * compilações do Centro Paula Souza tratadas como um ato só…).
 *
 *   npm run reclassificar              → só lista (não muda nada)
 *   npm run reclassificar -- --aplicar → apaga os listados
 *
 * Baixa de novo o texto de cada item (DOE-SP pela API, AMP pela matéria,
 * Querido Diário pelo .txt do diário). Item cujo texto não pôde ser baixado
 * fica como está. Depois de apagar, rode a coleta do período
 * (`npm run coletar -- AAAA-MM-DD AAAA-MM-DD --fonte=doe-sp`) para salvar os
 * atos separados das compilações.
 */
import { and, inArray, isNull } from "drizzle-orm";
import { obterDb } from "@/lib/db";
import { oportunidades } from "@/lib/db/schema";
import { comTitulo, lerMateria } from "@/lib/fontes/amp";
import { separarAtos, textoDoConteudo } from "@/lib/fontes/doe-sp";
import { classificarDocumento, classificarMateria } from "@/lib/ti";

const UA = { "User-Agent": "buscador-editais/0.1 (projeto academico)" };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Linha = typeof oportunidades.$inferSelect;

/** true = o classificador atual ainda aprova; false = não aprova; null = não deu para conferir. */
async function aindaAprovado(o: Linha): Promise<boolean | null> {
  try {
    if (o.fonte === "doe-sp") {
      const [id, parte] = o.idExterno.split("#");
      const resp = await fetch(`https://do-api-web-search.doe.sp.gov.br/v2/publications/${id}`, { headers: UA });
      if (!resp.ok) return null;
      const p = (await resp.json()) as { title?: string; content?: string };
      const atos = separarAtos(comTitulo(p.title ?? "", textoDoConteudo(p.content ?? "")));
      // Item antigo sem "#n" vindo de uma compilação: foi trocado pelos atos separados.
      if (!parte) return atos.length === 1 && classificarMateria(atos[0].texto) !== null;
      const ato = atos[Number(parte) - 1];
      return ato ? classificarMateria(ato.texto) !== null : false;
    }
    if (o.fonte === "amp") {
      const resp = await fetch(o.url, { headers: UA });
      if (!resp.ok) return null;
      return classificarMateria(comTitulo(o.titulo, lerMateria(await resp.text()))) !== null;
    }
    if (o.fonte === "querido-diario") {
      const resp = await fetch(o.url.replace(/\.pdf$/i, ".txt"), { headers: UA });
      if (!resp.ok) return null;
      return classificarDocumento(await resp.text()) !== null;
    }
  } catch {
    return null;
  }
  return null; // outras fontes: sem como baixar de novo
}

async function main() {
  const aplicar = process.argv.includes("--aplicar");
  const db = await obterDb();
  const linhas = await db
    .select()
    .from(oportunidades)
    .where(and(isNull(oportunidades.sinal), inArray(oportunidades.fonte, ["doe-sp", "amp", "querido-diario"])));

  const remover: Linha[] = [];
  let semConferir = 0;
  for (const o of linhas) {
    const ok = await aindaAprovado(o);
    if (ok === null) semConferir++;
    else if (!ok) {
      remover.push(o);
      console.log(`✗ #${o.id} ${o.fonte} ${o.dataPublicacao} ${o.titulo}`);
    }
    await esperar(700);
  }
  console.log(`\n${linhas.length} conferidos, ${remover.length} não passam mais, ${semConferir} sem conferir.`);
  if (!aplicar) {
    console.log("Nada foi apagado. Para apagar: npm run reclassificar -- --aplicar");
    return;
  }
  if (remover.length) {
    await db.delete(oportunidades).where(inArray(oportunidades.id, remover.map((o) => o.id)));
    console.log(`${remover.length} apagados.`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
