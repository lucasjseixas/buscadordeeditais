/**
 * URL pública do site. Ordem: NEXT_PUBLIC_SITE_URL (domínio próprio), depois o
 * domínio de produção que a Vercel injeta, e por fim localhost.
 */
export const URL_SITE = new URL(
  process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000"),
);

export const NOME_SITE = "editais.";
export const TITULO_SITE = "Concursos TI e Meio Ambiente — PR e SP";
export const DESCRICAO_SITE =
  "Concursos públicos e processos seletivos com vagas de TI, biologia e meio ambiente no Paraná e em São Paulo, atualizados diariamente.";
