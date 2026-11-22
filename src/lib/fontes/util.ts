/** Utilitários comuns às fontes. */

export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Monta uma mensagem legível incluindo a causa de baixo nível que o `fetch` esconde em `cause`. */
export function descreverErro(e: unknown): string {
  const partes: string[] = [];
  let atual: unknown = e;
  for (let i = 0; atual && i < 4; i++) {
    const err = atual as { name?: string; message?: string; code?: string; cause?: unknown };
    const texto = [err.code, err.message ?? String(atual)].filter(Boolean).join(" ");
    if (texto && !partes.includes(texto)) partes.push(texto);
    atual = err.cause;
  }
  return partes.join(" ← ");
}

const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e", "d"]);

/**
 * Padroniza o nome do município para o filtro não mostrar "TERRA ROXA" e
 * "Terra Roxa" como opções diferentes. Nomes já com maiúsculas e minúsculas
 * (ex.: "Pérola d'Oeste", vindo do Querido Diário) são mantidos.
 */
export function nomeMunicipio(nome: string | null | undefined): string | null {
  const limpo = nome?.replace(/\s+/g, " ").trim();
  if (!limpo) return null;
  if (limpo !== limpo.toUpperCase()) return limpo;
  return limpo
    .toLocaleLowerCase("pt-BR")
    .split(" ")
    .map((palavra, i) => {
      if (i > 0 && MINUSCULAS.has(palavra)) return palavra;
      // "d'oeste" → "d'Oeste"
      const apostrofo = palavra.match(/^(d')(.+)$/);
      if (apostrofo) return apostrofo[1] + apostrofo[2][0].toLocaleUpperCase("pt-BR") + apostrofo[2].slice(1);
      return palavra[0].toLocaleUpperCase("pt-BR") + palavra.slice(1);
    })
    .join(" ");
}
