# editais. — Buscador de concursos de TI e Meio Ambiente

> Concursos públicos e processos seletivos com vagas de **tecnologia da informação, biologia e meio ambiente** no **Paraná e em São Paulo**, coletados todo dia direto dos diários oficiais — e concursos **previstos**, detectados meses antes do edital sair.

![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169e1?logo=postgresql&logoColor=white)
![Vercel](https://img.shields.io/badge/deploy-Vercel-000?logo=vercel)
![Testes](https://img.shields.io/badge/testes-105_passando-2f6f4f)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-yellow)

**[Acessar o site →](https://buscadordeeditais.vercel.app)**

---

## O problema

Concursos de prefeituras e câmaras municipais são publicados em centenas de diários oficiais diferentes, em PDF ou HTML, misturados com licitações, nomeações e decretos. Os agregadores costumam cobrir bem os grandes concursos, mas deixam passar editais pequenos — justamente os que têm menos concorrência.

## A solução

Um pipeline que, uma vez por dia:

1. **Coleta** publicações de quatro fontes públicas (APIs e raspagem respeitando `robots.txt`);
2. **Classifica** cada ato com regras calibradas em casos reais: é abertura de inscrições? Tem cargo de uma das áreas? Ou é licitação, nomeação, resultado, lei…?
3. **Grava** as oportunidades no Postgres, sem duplicar, e registra o resultado de cada coleta;
4. **Exibe** tudo numa página com busca full-text em português e filtros por área, estado, município, tipo e data.

## Funcionalidades

- **Editais abertos** com vaga de TI (analista de sistemas, técnico em informática, programador…) ou meio ambiente (biólogo, engenheiro ambiental/sanitarista, fiscal ambiental…).
- **Concursos previstos**: sinais que costumam vir meses antes do edital — contratação da banca organizadora, nomeação de comissão e autorização do concurso.
- **Busca full-text** em português (Postgres `tsvector`), com filtros combináveis e URLs compartilháveis.
- **Tema claro e escuro**, layout responsivo e acessível.
- **Operação autônoma**: coleta agendada, tolerância a falhas, alerta por webhook quando uma fonte falha.

## Arquitetura

```
Vercel Cron  (1x/dia por fonte, a partir das 06h de Brasília)
   │
   ▼
GET /api/cron/coletar?fonte=<nome>          ← protegido por CRON_SECRET
   │
   ├─ src/lib/fontes/*        coleta (API ou raspagem), com prazo e retentativas
   ├─ src/lib/ti.ts           classificador: abertura? cargo da área? ruído?
   ├─ src/lib/previsao.ts     sinais de concurso previsto
   │
   ├─ upsert em `oportunidades`  (chave: fonte + id externo)
   ├─ log em `coletas`           (ok · parcial · erro)
   └─ alerta via webhook se algo falhar

Next.js App Router (Server Components)  →  busca + filtros  →  página
```

### Fontes de dados

| Fonte | Tipo | O que fornece |
|---|---|---|
| [Querido Diário](https://queridodiario.org.br) (Open Knowledge Brasil) | API pública | Texto integral dos diários municipais de PR e SP |
| [Diário Oficial dos Municípios do PR (AMP)](https://www.diariomunicipal.com.br/amp/) | Raspagem | Atos de centenas de prefeituras e câmaras do PR |
| [PNCP](https://pncp.gov.br) — PR e SP | API oficial | Contratações de bancas organizadoras (concursos previstos) |

## Decisões técnicas

**Classificador por regras, não por IA.** Diários oficiais têm linguagem muito padronizada, então regras explícitas são previsíveis, auditáveis e não têm custo por chamada. As regras foram calibradas com publicações reais, e cada falso positivo corrigido virou um teste. Alguns exemplos:
- termos genéricos ("informática") só contam perto de uma palavra de cargo, porque "noções de informática" aparece no conteúdo programático de qualquer prova;
- atos de nomeação, resultado ou prorrogação que *citam* o edital de abertura são descartados pelo preâmbulo;
- marcas de gênero ("Técnico(a)", "Engenheiro/a") são normalizadas sem alterar as posições no texto, para que o trecho exibido continue correto.

**Funções serverless com prazo.** A Vercel encerra a função aos 300 s. Cada fonte tem seu próprio cron e recebe um prazo; ao atingi-lo, grava o que já encontrou com status `parcial`. A coleta cobre os últimos 3 dias, então o que ficou de fora entra no dia seguinte. Execuções interrompidas no meio são detectadas e marcadas como erro na próxima.

**Mesmo código, dois bancos.** Em desenvolvimento, sem configuração, o app usa **PGlite** (Postgres embutido em WebAssembly). Em produção usa Postgres de verdade (Supabase, via pooler em modo transação). O schema é criado automaticamente.

**Coleta responsável.** Pausas entre requisições, respeito a `robots.txt` e a limites de taxa (HTTP 429), `User-Agent` identificado e só uma coleta por dia.

## Rodando localmente

Requisitos: Node.js 22+.

```bash
npm install
npm run seed:demo   # opcional: dados fictícios para ver a interface
npm run coletar     # coleta real dos últimos 3 dias
npm run dev         # http://localhost:3000
```

Sem `DATABASE_URL`, os dados ficam em `./.data/pglite`. O PGlite aceita um processo por vez: pare o `npm run dev` antes de rodar `npm run coletar`.

### Comandos

| Comando | Descrição |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run coletar` | Coleta dos últimos 3 dias |
| `npm run coletar -- 2026-10-01 2026-10-15` | Coleta de um período (histórico, em blocos de ~15 dias) |
| `npm run coletar -- --fonte=amp` | Só uma fonte (combina com as datas) |
| `npm run diagnostico` | Testa a conexão com as fontes e mostra a causa de falhas |
| `npm test` | Testes (Vitest) |
| `npm run typecheck` / `npm run lint` | Tipos e lint |

### Variáveis de ambiente

Crie um `.env.local` (já ignorado pelo git):

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | Em produção | Connection string do Postgres. Sem ela, usa PGlite local |
| `CRON_SECRET` | Em produção | Protege `/api/cron/coletar`; a Vercel envia como `Bearer` |
| `ALERTA_WEBHOOK_URL` | Não | Webhook do Discord ou Slack para avisar falhas na coleta |
| `SITE_URL` | Não | Domínio próprio; na Vercel, usa o domínio de produção |
| `INLABS_EMAIL` / `INLABS_SENHA` | Para o DOU | Login do INLABS (cadastro gratuito em inlabs.in.gov.br) |
| `QUERIDO_DIARIO_UFS` | Não | Estados filtrados no Querido Diário (padrão `PR,SP,ES,MS`) |

## Deploy

1. Crie um banco Postgres (Supabase ou Neon) e copie a connection string — no Supabase, a do pooler (porta 6543).
2. Importe o repositório na Vercel e defina `DATABASE_URL` e `CRON_SECRET`.
3. Os crons já estão em [`vercel.json`](vercel.json), um por fonte.
4. Popule o histórico uma vez pelo terminal: `npm run coletar -- <início> <fim>`.

## Estrutura

```
src/
├── app/                 páginas, rota do cron, SEO (robots, sitemap, Open Graph)
└── lib/
    ├── fontes/          uma implementação por fonte (interface `Fonte`)
    ├── db/              schema Drizzle + conexão (Postgres ou PGlite)
    ├── ti.ts            classificador de áreas e de editais
    ├── previsao.ts      detecção de concursos previstos
    ├── coleta.ts        orquestração, prazos e log
    └── busca.ts         consultas da página
scripts/                 coleta, diagnóstico e dados de demonstração
tests/                   casos reais do que entra e do que fica de fora
```

Para adicionar uma fonte, implemente a interface `Fonte` em `src/lib/fontes/<nome>.ts`, registre-a em `src/lib/fontes/index.ts` e inclua um cron no `vercel.json`. Para adicionar uma área, inclua-a em `AREAS`, em `src/lib/ti.ts` — o filtro aparece sozinho na página.

## Próximos passos

- [ ] Extrair prazo de inscrição e marcar editais encerrados
- [ ] Extrair número de vagas e salário
- [ ] Unificar o mesmo edital encontrado por fontes diferentes
- [ ] Diários oficiais estaduais (DIOE-PR, DOE-SP) e sites das bancas
- [ ] Alertas por e-mail para buscas salvas

## Licença

Distribuído sob a licença MIT. Veja [`LICENSE`](LICENSE).

## Aviso

Este projeto não é oficial e não tem vínculo com os órgãos citados. Os dados vêm de fontes públicas e podem conter erros de classificação: **confira sempre o edital original** antes de se inscrever.

---

Desenvolvido por **LJAS** · [github.com/lucasjseixas](https://github.com/lucasjseixas)
