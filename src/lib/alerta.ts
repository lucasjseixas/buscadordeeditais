import type { ResultadoFonte } from "./coleta";

/**
 * Avisa por webhook (Discord, ou Slack em modo compatível) quando alguma fonte
 * falha ou fica incompleta. Sem ALERTA_WEBHOOK_URL, não faz nada.
 * Nunca lança: um alerta que falha não pode derrubar a coleta.
 */
export async function alertarSeFalhou(resultados: ResultadoFonte[]): Promise<void> {
  const url = process.env.ALERTA_WEBHOOK_URL;
  const problemas = resultados.filter((r) => r.status !== "ok");
  if (!url || problemas.length === 0) return;

  const linhas = problemas.map(
    (r) => `• **${r.fonte}**: ${r.status === "erro" ? "falhou" : "incompleta"} (${r.encontradas} itens)${r.erro ? ` — ${r.erro.slice(0, 300)}` : ""}`,
  );
  const texto = `⚠️ Coleta de editais com problema\n${linhas.join("\n")}`;

  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // "content" = Discord; "text" = Slack.
      body: JSON.stringify({ content: texto, text: texto }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.error("falha ao enviar alerta:", e);
  }
}
