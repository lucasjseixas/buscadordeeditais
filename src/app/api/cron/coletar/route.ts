import { timingSafeEqual } from "node:crypto";
import { executarColeta } from "@/lib/coleta";
import { alertarSeFalhou } from "@/lib/alerta";
import { FONTES } from "@/lib/fontes";

/**
 * Coleta diária. A Vercel Cron chama esta rota uma vez por dia POR FONTE
 * (ver vercel.json: /api/cron/coletar?fonte=<nome>), enviando o header
 * `Authorization: Bearer <CRON_SECRET>`. Sem `fonte`, roda todas em sequência
 * dividindo o mesmo prazo.
 *
 * Manual: curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3000/api/cron/coletar?fonte=amp"
 */
export const maxDuration = 300;

/** Margem para gravar no banco e responder antes de a plataforma matar a função. */
const MARGEM_MS = 45_000;

function autorizado(request: Request): boolean {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return false;
  const recebido = Buffer.from(request.headers.get("authorization") ?? "");
  const esperado = Buffer.from(`Bearer ${segredo}`);
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

export async function GET(request: Request) {
  const inicio = Date.now();
  if (!autorizado(request)) {
    return Response.json({ erro: "não autorizado" }, { status: 401 });
  }

  const nome = new URL(request.url).searchParams.get("fonte");
  const fontes = nome ? FONTES.filter((f) => f.nome === nome) : FONTES;
  if (fontes.length === 0) {
    return Response.json(
      { erro: `fonte desconhecida: ${nome}`, opcoes: FONTES.map((f) => f.nome) },
      { status: 400 },
    );
  }

  const resultados = await executarColeta(undefined, fontes, { prazo: inicio + maxDuration * 1000 - MARGEM_MS });
  await alertarSeFalhou(resultados);
  const falhou = resultados.some((r) => r.status === "erro");
  return Response.json({ resultados }, { status: falhou ? 500 : 200 });
}
