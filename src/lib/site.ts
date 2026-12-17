/**
 * URL pública do site. Ordem: SITE_URL (domínio próprio), depois o
 * domínio de produção que a Vercel injeta, e por fim localhost.
 */
export const URL_SITE = new URL(
  process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000"),
);

export const NOME_SITE = "editais.";
export const TITULO_SITE = "Editais de Concursos de TI e Meio Ambiente — PR, SP, ES e MS";
export const DESCRICAO_SITE =
  "Editais de concursos públicos e processos seletivos com vagas de TI, biologia e meio ambiente no Paraná, São Paulo, Espírito Santo e Mato Grosso do Sul, atualizados diariamente.";
