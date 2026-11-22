/**
 * Roda a coleta pelo terminal: `npm run coletar`
 * Período específico (backfill): `npm run coletar -- 2026-11-01 2026-11-19`
 * Só uma fonte: `npm run coletar -- --fonte=amp` (pode combinar com as datas)
 */
import { executarColeta, periodoPadrao } from "@/lib/coleta";
import { FONTES } from "@/lib/fontes";

async function main() {
  const args = process.argv.slice(2);
  const nomeFonte = args.find((a) => a.startsWith("--fonte="))?.split("=")[1];
  const [desde, ate] = args.filter((a) => !a.startsWith("--"));
  const periodo = desde ? { desde, ate: ate ?? desde } : periodoPadrao();
  const fontes = nomeFonte ? FONTES.filter((f) => f.nome === nomeFonte) : FONTES;
  if (fontes.length === 0) throw new Error(`Fonte desconhecida: ${nomeFonte}. Opções: ${FONTES.map((f) => f.nome).join(", ")}`);
  console.log(`Coletando de ${periodo.desde} a ${periodo.ate} (${fontes.map((f) => f.nome).join(", ")})…`);
  const inicio = Date.now();
  const resultados = await executarColeta(periodo, fontes);
  console.table(resultados);
  console.log(`Tempo: ${Math.round((Date.now() - inicio) / 1000)} s`);
  process.exit(resultados.some((r) => r.status === "erro") ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
