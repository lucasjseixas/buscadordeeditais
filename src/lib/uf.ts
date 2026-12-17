/** Estados cobertos pelo app. Para incluir outro, adicione aqui, em QUERIDO_DIARIO_UFS e nas fontes por estado. */
export const UFS = ["PR", "SP", "ES", "MS"] as const;
export type Uf = (typeof UFS)[number];

export const NOMES_UF: Record<Uf, string> = {
  PR: "Paraná",
  SP: "São Paulo",
  ES: "Espírito Santo",
  MS: "Mato Grosso do Sul",
};

/** "do Paraná", "de São Paulo", "do Espírito Santo", "de Mato Grosso do Sul". */
export const PREPOSICAO_UF: Record<Uf, string> = { PR: "do", SP: "de", ES: "do", MS: "de" };

/** Os dois primeiros dígitos do código IBGE do município identificam o estado. */
const PREFIXO_IBGE: Record<string, Uf> = { "41": "PR", "35": "SP", "32": "ES", "50": "MS" };

export function ehUf(v: string | null | undefined): v is Uf {
  return (UFS as readonly string[]).includes(v ?? "");
}

/** UF a partir da sigla informada ou, sem ela, do código IBGE. Fora dos estados cobertos → null. */
export function ufDe(sigla: string | null | undefined, codigoIbge?: string | null): Uf | null {
  const s = sigla?.toUpperCase();
  if (s) return ehUf(s) ? s : null;
  return PREFIXO_IBGE[String(codigoIbge ?? "").slice(0, 2)] ?? null;
}
