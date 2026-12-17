import { date, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const oportunidades = pgTable(
  "oportunidades",
  {
    id: serial("id").primaryKey(),
    fonte: text("fonte").notNull(),
    idExterno: text("id_externo").notNull(),
    titulo: text("titulo").notNull(),
    tipo: text("tipo").notNull(), // "concurso" | "processo_seletivo"
    orgao: text("orgao"),
    municipio: text("municipio"),
    uf: text("uf"),
    codigoIbge: text("codigo_ibge"),
    dataPublicacao: date("data_publicacao").notNull(),
    url: text("url").notNull(),
    trecho: text("trecho").notNull(),
    termosTi: text("termos_ti").array().notNull(),
    /** Concurso previsto: "banca" | "comissao" | "autorizacao". Nulo = edital aberto. */
    sinal: text("sinal"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("oportunidades_fonte_id_externo").on(t.fonte, t.idExterno)],
);

/** Log de cada execução da coleta diária, para saber se algo falhou. */
export const coletas = pgTable("coletas", {
  id: serial("id").primaryKey(),
  fonte: text("fonte").notNull(),
  iniciadoEm: timestamp("iniciado_em", { withTimezone: true }).notNull().defaultNow(),
  finalizadoEm: timestamp("finalizado_em", { withTimezone: true }),
  status: text("status").notNull(), // "executando" | "ok" | "parcial" | "erro"
  encontradas: integer("encontradas").notNull().default(0),
  erro: text("erro"),
});

/**
 * SQL que cria as tabelas, se ainda não existirem. Mantido junto ao schema
 * para o app funcionar sem passo de migração. Quando o projeto crescer,
 * troque por migrações do drizzle-kit.
 */
export const SQL_CRIAR_SCHEMA = `
CREATE TABLE IF NOT EXISTS oportunidades (
  id serial PRIMARY KEY,
  fonte text NOT NULL,
  id_externo text NOT NULL,
  titulo text NOT NULL,
  tipo text NOT NULL,
  orgao text,
  municipio text,
  codigo_ibge text,
  data_publicacao date NOT NULL,
  url text NOT NULL,
  trecho text NOT NULL,
  termos_ti text[] NOT NULL DEFAULT '{}',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS oportunidades_fonte_id_externo ON oportunidades (fonte, id_externo);
-- Coluna uf (nov/2026): bancos antigos ganham a coluna; tudo que veio da AMP/demonstração é do PR.
ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS uf text;
UPDATE oportunidades SET uf = 'PR' WHERE uf IS NULL AND (fonte IN ('amp', 'demo') OR codigo_ibge LIKE '41%');
UPDATE oportunidades SET uf = 'SP' WHERE uf IS NULL AND codigo_ibge LIKE '35%';
-- Coluna sinal (nov/2026): concursos previstos.
ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS sinal text;
CREATE INDEX IF NOT EXISTS oportunidades_data ON oportunidades (data_publicacao DESC);
-- Busca por texto (dez/2026): passou a incluir o órgão ("Fatec", "Unesp"…). A expressão
-- tem de ser idêntica à de DOCUMENTO em src/lib/busca.ts para o índice ser usado.
DROP INDEX IF EXISTS oportunidades_busca;
CREATE INDEX IF NOT EXISTS oportunidades_busca_v2 ON oportunidades
  USING gin (to_tsvector('portuguese', titulo || ' ' || coalesce(orgao, '') || ' ' || coalesce(municipio, '') || ' ' || trecho));

CREATE TABLE IF NOT EXISTS coletas (
  id serial PRIMARY KEY,
  fonte text NOT NULL,
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  finalizado_em timestamptz,
  status text NOT NULL,
  encontradas integer NOT NULL DEFAULT 0,
  erro text
);
CREATE INDEX IF NOT EXISTS coletas_fonte_inicio ON coletas (fonte, iniciado_em DESC);
`;
