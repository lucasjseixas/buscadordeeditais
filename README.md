# Buscador de concursos de TI, Biologia e Meio Ambiente — Paraná e São Paulo

Web app que lista **concursos públicos e processos seletivos no Paraná e em São Paulo com vagas de TI, biologia,
engenharia ambiental/sanitária e meio ambiente**,
coletados uma vez por dia dos diários oficiais municipais.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Drizzle ORM · Postgres.

## Rodando localmente

```bash
npm install
cp .env.example .env.local   # opcional em dev
npm run seed:demo            # (opcional) 4 registros fictícios para ver a tela
npm run coletar              # coleta real dos últimos 3 dias
npm run coletar -- 2026-08-22 2026-09-05   # (opcional) histórico, em blocos de ~15 dias
npm run dev                  # http://localhost:3000
```

Sem `DATABASE_URL`, o app usa **PGlite** (Postgres embutido) gravando em `./.data/pglite`.
As tabelas são criadas automaticamente na primeira conexão.

> **Um processo por vez.** O PGlite não aceita dois processos abrindo o mesmo banco. Com
> `npm run dev` rodando, `npm run coletar` recusa com uma mensagem explicando o motivo. Nesse caso,
> pare o servidor ou colete pela rota, dentro do próprio servidor:
> `curl -H "Authorization: Bearer <CRON_SECRET do .env.local>" "http://localhost:3000/api/cron/coletar?fonte=amp"`.
> Em produção, com `DATABASE_URL`, não há essa limitação.

Se a coleta falhar, rode `npm run diagnostico`: ele testa a conexão com a API e mostra a causa exata do erro.

Outros comandos: `npm test` (vitest), `npm run typecheck`, `npm run lint`,
`npm run coletar -- 2026-10-01 2026-11-19` (coleta de um período, para popular o histórico),
`npm run coletar -- --fonte=amp` (só uma fonte; combina com as datas).

## Como funciona

```
Vercel Cron (1x/dia por fonte, entre 06h e 06h45 de Brasília)
  └─ GET /api/cron/coletar?fonte=<nome>   (protegido por CRON_SECRET)
       └─ src/lib/coleta.ts  → roda a fonte (src/lib/fontes/) com prazo
            └─ classificador src/lib/ti.ts (é abertura de concurso/PSS? tem cargo de TI?)
                 └─ upsert na tabela `oportunidades` + log na tabela `coletas`
Página / (src/app/page.tsx) → busca full-text em português + filtros + status de cada fonte
```

**Tempo limite.** A função da Vercel morre aos 300 s. Por isso cada fonte tem seu
próprio cron e recebe um prazo (300 s − 45 s de margem): ao atingi-lo, ela para de
buscar e grava o que já encontrou, com status `parcial`. Como a coleta cobre os
últimos 3 dias, o que ficou de fora costuma entrar no dia seguinte. Execuções que
ficaram presas em `executando` (processo morto) são marcadas como `erro` na
execução seguinte. Pelo terminal (`npm run coletar`) não há prazo.

**Histórico.** O cron diário cobre só os últimos 3 dias (3 meses levariam ~45 min, muito acima
dos 300 s), mas nada é apagado: o histórico cresce sozinho. Para começar já com meses de dados,
rode o backfill pelo terminal uma vez, em blocos de ~15 dias (cada consulta da AMP pagina até
500 resultados; períodos longos demais seriam truncados — a coleta avisa quando isso acontece).

**Status.** `ok` = terminou sem problemas; `parcial` = gravou resultados, mas uma
consulta falhou ou o prazo acabou (detalhes na coluna `erro` e no tooltip da página);
`erro` = a fonte não trouxe nada (ex.: API fora do ar em todas as consultas).

### Fontes

| Fonte | Status | Observação |
|---|---|---|
| [Querido Diário](https://queridodiario.org.br) (Open Knowledge Brasil) | **implementada** (PR e SP) | API pública com o texto dos diários municipais. Cobre 240 dos 645 municípios de SP e 46 do PR (nov/2026). A API não filtra por estado: a busca é nacional e o filtro é feito no código (`QUERIDO_DIARIO_UFS`, padrão `PR,SP`). ~2 min por coleta de 3 dias. Às vezes fica fora do ar (503); nesses dias a fonte aparece como "falhou". |
| [PNCP](https://pncp.gov.br) — Portal Nacional de Contratações Públicas | **implementada** (só previstos) | API oficial de consulta. Lista todas as contratações do estado (sem busca por texto) e filtra as de "organização/realização de concurso". Uma fonte por estado (`pncp-pr`, `pncp-sp`). Tem limite de requisições (HTTP 429): ~1 req a cada 2,5 s. |
| Diário Oficial da Cidade de SP / DOE-SP | a fazer | Capital e concursos estaduais de SP: sites próprios, sem API documentada (raspagem). Os demais municípios paulistas não têm um diário único como a AMP. |
| [Diário Oficial dos Municípios do PR (AMP)](https://www.diariomunicipal.com.br/amp/) | **implementada** | Sem API: usa a busca avançada do site (robots.txt libera) e lê cada matéria. Cobre centenas de prefeituras e câmaras do PR. Matérias com título de nomeação/convocação/resultado nem são baixadas. Leva ~3 min para 3 dias. |
| Diário Oficial do Estado do PR (DIOE) | a fazer | Concursos estaduais (SEAP, Celepar, universidades estaduais). Exige raspagem. |
| Sites das bancas (ex.: NC/UFPR, Fundatec, IBFC, Instituto AOCP) | a fazer | Páginas "concursos abertos"; uma fonte por banca. |
| Agregadores (PCI Concursos etc.) | não recomendado como base | Sem API; verificar termos de uso e robots.txt antes de raspar. Útil para conferir cobertura manualmente. |

**Estados.** Cada oportunidade guarda a `uf` (coluna criada automaticamente em bancos antigos).
Para cobrir outro estado: inclua a sigla em `src/lib/uf.ts` (`UFS` e o prefixo IBGE) e em
`QUERIDO_DIARIO_UFS`; o filtro da página aparece sozinho.

Para adicionar uma fonte: crie `src/lib/fontes/<nome>.ts` implementando a interface `Fonte`
(`src/lib/fontes/tipos.ts`) e registre em `src/lib/fontes/index.ts`.

> A API mudou de endereço em 2026: o padrão agora é `https://api.queridodiario.org.br`
> (o antigo `api.queridodiario.ok.org.br` recusa HTTPS). Se mudar de novo, defina
> `QUERIDO_DIARIO_URL` sem alterar o código.

### Concursos previstos (aba "Previstos")

Sinais que costumam vir **meses antes** do edital, para qualquer cargo (sem filtro de área),
em `src/lib/previsao.ts`:

- `banca`: contratação da empresa/instituição organizadora (PNCP, e licitações/extratos nos diários);
- `comissao`: nomeação da comissão organizadora ou de estudos do concurso;
- `autorizacao`: ato que autoriza a realização do concurso.

Ficam na mesma tabela, com a coluna `sinal` preenchida (nula = edital aberto), e nunca se
misturam com os editais abertos na página. Não indicam cargos nem datas: o edital pode demorar
ou não sair.

### Ajustando as áreas (o que conta como "TI" ou "ambiental")

As áreas ficam em `AREAS`, em `src/lib/ti.ts`: cada uma tem cargos (contam sozinhos, ex.: `CARGOS_TI`,
`CARGOS_AMBIENTAL`) e termos genéricos/formações (só contam perto de uma palavra de cargo). Para criar
uma área nova, inclua-a em `AREAS` — o filtro da página aparece sozinho. O campo `termosTi` guarda os
termos de todas as áreas (o nome é histórico) e as consultas
enviadas a cada fonte em `CONSULTAS` / `CONSULTAS_AMP`, no arquivo da fonte. Há dois classificadores:

- `classificarDocumento`: para um diário inteiro (Querido Diário), que mistura vários atos —
  olha uma janela curta em volta de cada menção a abertura de inscrições.
- `classificarMateria`: para um único ato (AMP) — se o preâmbulo anuncia a abertura (e não
  um resultado/convocação), um cargo de TI em qualquer ponto do edital conta, já que o quadro
  de vagas costuma vir milhares de caracteres depois.

Os testes em `tests/` mostram exemplos reais do que entra e do que fica de fora.

## Deploy (Vercel)

1. Crie um banco Postgres grátis (Neon ou Supabase) e copie a connection string.
2. Importe o repositório na Vercel e defina `DATABASE_URL` e `CRON_SECRET`.
3. O `vercel.json` já agenda um cron por fonte (AMP, Querido Diário, PNCP-PR e PNCP-SP, a cada 15 min a partir das 06h de Brasília).
   Ao adicionar uma fonte, inclua um cron para ela.
4. Teste manualmente: `curl -H "Authorization: Bearer $CRON_SECRET" "https://<app>/api/cron/coletar?fonte=amp"`.

## Próximos passos sugeridos

- Conferir a coleta real e calibrar termos/consultas (falsos positivos).
- Juntar o mesmo edital achado por fontes diferentes (hoje aparece uma vez por fonte).
- Fonte do Diário Oficial do Estado.
- Extrair número de vagas, salário e data de inscrição do texto.
- Alertas por e-mail para buscas salvas.
