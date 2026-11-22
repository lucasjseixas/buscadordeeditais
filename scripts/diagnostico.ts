/**
 * Testa a conexão com a API do Querido Diário e mostra a causa exata se falhar:
 * `npm run diagnostico`
 */
import { montarUrl } from "@/lib/fontes/querido-diario";
import { descreverErro } from "@/lib/fontes/util";

async function main() {
  console.log(`Node ${process.version}`);
  for (const v of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "NODE_EXTRA_CA_CERTS"]) {
    if (process.env[v]) console.log(`${v} = ${process.env[v]}`);
  }
  const url = montarUrl('"concurso público" informática', { desde: "2026-11-01", ate: "2026-11-20" }, 0).replace(
    "size=100",
    "size=1",
  );
  console.log(`GET ${url}`);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    const corpo = await r.text();
    console.log(`HTTP ${r.status}`);
    console.log(corpo.slice(0, 1500));
  } catch (e) {
    console.error(`FALHOU: ${descreverErro(e)}`);
    process.exit(1);
  }
}

main();
