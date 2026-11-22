import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { buscarOportunidades, listarMunicipios, resumo, ultimasColetas } from "@/lib/busca";
import { lerFiltros, OPCOES_DIAS, urlPagina, type ParamsUrl } from "@/lib/filtros";
import { AREAS, areasDosTermos, rotuloTermo, type Area } from "@/lib/ti";
import { ehUf, NOMES_UF, UFS } from "@/lib/uf";
import { BandeiraUf } from "./bandeira-uf";
import { ROTULO_SINAL, type Sinal } from "@/lib/previsao";

const NOMES_FONTES: Record<string, string> = {
  "querido-diario": "Querido Diário",
  amp: "Diário dos Municípios (AMP)",
  "pncp-pr": "PNCP — PR",
  "pncp-sp": "PNCP — SP",
  demo: "Demonstração",
};

const ROTULO_STATUS: Record<string, string> = {
  ok: "ok",
  parcial: "incompleta",
  erro: "falhou",
  executando: "em andamento",
};

/** Cor do pontinho de status de cada fonte (classes escritas por inteiro, para o Tailwind achá-las). */
const COR_STATUS: Record<string, string> = {
  ok: "bg-success",
  parcial: "bg-warning",
  erro: "bg-error",
  executando: "bg-info",
};

function formatarData(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

const fusoBr = { timeZone: "America/Sao_Paulo" } as const;

export default function Pagina({ searchParams }: PageProps<"/">) {
  return (
    <main>
      <section className="mx-auto w-full max-w-5xl px-4 pb-14 pt-14 sm:pt-20">
        <h1 className="titulo-display max-w-3xl text-5xl sm:text-7xl">
          Concursos de TI e meio ambiente, <span className="marca-texto">antes</span> de todo mundo.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-base-content/75">
          Editais abertos e concursos previstos no Paraná e em São Paulo — tecnologia da informação, biologia,
          engenharia ambiental e meio ambiente — lidos todo dia nos diários oficiais.
        </p>
      </section>

      <Suspense fallback={<div className="faixa h-40" />}>
        <FaixaNumeros />
      </Suspense>

      <section className="secao-alt">
        <div className="mx-auto w-full max-w-5xl px-4 py-12">
          <Suspense fallback={<span className="loading loading-dots loading-md" aria-label="Carregando" />}>
            <Busca searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </main>
  );
}

async function FaixaNumeros() {
  await connection(); // sempre consultar o banco na hora da requisição
  const [r, fontes] = await Promise.all([resumo(), ultimasColetas()]);
  const quando = r.atualizadoEm
    ? r.atualizadoEm.toLocaleString("pt-BR", { ...fusoBr, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "ainda não";
  const numeros = [
    { valor: r.abertos, rotulo: r.abertos === 1 ? "edital aberto" : "editais abertos", nota: "com vaga de TI ou meio ambiente" },
    { valor: r.previstos, rotulo: r.previstos === 1 ? "concurso previsto" : "concursos previstos", nota: "banca, comissão ou autorização" },
    { valor: r.municipios, rotulo: r.municipios === 1 ? "município" : "municípios", nota: "no Paraná e em São Paulo" },
    { valor: quando, rotulo: "última coleta", nota: "atualizado uma vez por dia" },
  ];
  return (
    <section className="faixa">
      <div className="mx-auto w-full max-w-5xl px-4 py-8">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4">
          {numeros.map((n) => (
            <div key={n.rotulo} className="border-l-2 border-accent/70 pl-4">
              <dt className="sr-only">{n.rotulo}</dt>
              <dd className="titulo-display text-3xl sm:text-4xl">{n.valor}</dd>
              <dd className="mt-1 text-sm font-bold">{n.rotulo}</dd>
              <dd className="text-xs opacity-70">{n.nota}</dd>
            </div>
          ))}
        </dl>
        {fontes.length > 0 && (
          <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 border-t border-current/15 pt-4 text-xs opacity-85">
            {fontes.map((c) => (
              <li key={c.fonte} className="flex items-center gap-2" title={c.erro ?? undefined}>
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${COR_STATUS[c.status] ?? "bg-base-300"}`} />
                {NOMES_FONTES[c.fonte] ?? c.fonte}
                <span className="opacity-70">
                  {ROTULO_STATUS[c.status] ?? c.status}
                  {c.status !== "erro" && c.status !== "executando" ? ` · ${c.encontradas} na última coleta` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

async function Busca({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  await connection();
  const filtros = lerFiltros(await searchParams);
  const [resultado, municipios] = await Promise.all([buscarOportunidades(filtros), listarMunicipios()]);

  const linkPagina = (p: number) => urlPagina(filtros, p);
  const filtrando = Boolean(filtros.q || filtros.area || filtros.uf || filtros.municipio || filtros.tipo || filtros.dias);

  const aba = (previstos: boolean) => urlPagina({ ...filtros, previstos, area: undefined }, 1);
  /** Limpa os filtros, mas continua na mesma aba. */
  const limpar = filtros.previstos ? "/?ver=previstos" : "/";

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h2 className="titulo-display text-3xl sm:text-4xl">
          {filtros.previstos ? (
            <>
              Concursos <span className="text-primary">a caminho.</span>
            </>
          ) : (
            <>
              Editais <span className="text-primary">abertos.</span>
            </>
          )}
        </h2>
        <div role="tablist" className="flex gap-2">
          <Link
            role="tab"
            aria-selected={!filtros.previstos}
            href={aba(false)}
            className={`btn btn-fofo btn-sm sm:btn-md ${filtros.previstos ? "btn-claro" : "btn-primary"}`}
          >
            Editais abertos
          </Link>
          <Link
            role="tab"
            aria-selected={Boolean(filtros.previstos)}
            href={aba(true)}
            className={`btn btn-fofo btn-sm sm:btn-md ${filtros.previstos ? "btn-primary" : "btn-claro"}`}
          >
            Previstos
          </Link>
        </div>
      </div>

      {filtros.previstos && (
        <div role="note" className="mb-5 flex gap-3 rounded-box border border-warning/60 bg-warning/15 p-4 text-sm">
          <span aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 rounded-sm bg-warning" />
          <p>
            Concursos que <strong>ainda não têm edital</strong>, mas já deram sinais nos diários oficiais e no PNCP:
            contratação da banca, comissão nomeada ou autorização. Não indicam cargos nem datas — o edital pode levar
            meses, ou não sair.
          </p>
        </div>
      )}

      <form method="get" className="card-papel mb-6 p-4 sm:p-5">
        {filtros.previstos && <input type="hidden" name="ver" value="previstos" />}
        <label className="input input-lg w-full rounded-field border-base-300 bg-base-200/60">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 opacity-50" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            name="q"
            type="search"
            aria-label="Buscar"
            maxLength={200}
            defaultValue={filtros.q}
            placeholder={filtros.previstos ? "Buscar (ex.: Campinas, prefeitura)" : "Buscar (ex.: programador, biólogo)"}
            className="grow"
          />
        </label>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {/* Previstos não têm cargos: o filtro de área não se aplica. */}
          {!filtros.previstos && (
            <select name="area" aria-label="Área" defaultValue={filtros.area ?? ""} className="select w-full border-base-300">
              <option value="">Todas as áreas</option>
              {(Object.keys(AREAS) as Area[]).map((a) => (
                <option key={a} value={a}>
                  {AREAS[a].rotulo}
                </option>
              ))}
            </select>
          )}
          <select name="uf" aria-label="Estado" defaultValue={filtros.uf ?? ""} className="select w-full border-base-300">
            <option value="">PR e SP</option>
            {UFS.map((u) => (
              <option key={u} value={u}>
                {NOMES_UF[u]}
              </option>
            ))}
          </select>
          <select name="municipio" aria-label="Município" defaultValue={filtros.municipio ?? ""} className="select w-full border-base-300">
            <option value="">Todos os municípios</option>
            {municipios.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select name="tipo" aria-label="Tipo de seleção" defaultValue={filtros.tipo ?? ""} className="select w-full border-base-300">
            <option value="">Concurso e PSS</option>
            <option value="concurso">Concurso público</option>
            <option value="processo_seletivo">Processo seletivo</option>
          </select>
          <select name="dias" aria-label="Data de publicação" defaultValue={String(filtros.dias ?? "")} className="select w-full border-base-300">
            <option value="">Qualquer data</option>
            {OPCOES_DIAS.map((d) => (
              <option key={d} value={d}>
                Últimos {d} dias
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary btn-fofo">
            Buscar
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </form>

      <div className="mb-3 flex items-center justify-between text-sm text-base-content/70">
        <span className="font-bold">
          {resultado.total} {resultado.total === 1 ? "resultado" : "resultados"}
        </span>
        {filtrando && resultado.total > 0 && (
          <Link href={limpar} className="link link-primary font-bold">
            Limpar filtros
          </Link>
        )}
      </div>

      <ul className="space-y-3">
        {resultado.itens.map((op) => (
          <li key={op.id} className="card-papel p-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <h3 className="titulo-display text-xl leading-tight sm:text-2xl">
                <a href={op.url} target="_blank" rel="noreferrer" className="hover:text-primary">
                  {op.titulo}
                  <span aria-hidden="true" className="ml-1 text-primary">
                    ↗
                  </span>
                </a>
              </h3>
              <span className="pt-1 text-xs font-bold text-base-content/60">{formatarData(op.dataPublicacao)}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-base-content/60">
              <span className={`badge badge-sm font-bold ${op.tipo === "concurso" ? "badge-primary" : "badge-secondary"}`}>
                {op.tipo === "concurso" ? "Concurso" : "PSS"}
              </span>
              {op.sinal && <span className="badge badge-sm badge-warning font-bold">{ROTULO_SINAL[op.sinal as Sinal] ?? op.sinal}</span>}
              {areasDosTermos(op.termosTi).map((a) => (
                <span key={a} className="badge badge-sm badge-accent font-bold">
                  {AREAS[a].rotulo}
                </span>
              ))}
              {ehUf(op.uf) && <BandeiraUf uf={op.uf} />}
              {op.orgao && <span className="ml-1">{op.orgao}</span>}
            </div>
            <p className="mt-3 line-clamp-3 text-[15px] leading-relaxed text-base-content/80">{op.trecho}</p>
            {op.termosTi.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-base-300 pt-3">
                {op.termosTi.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5 text-xs font-bold text-base-content/75">
                    <span aria-hidden="true" className="grid h-4 w-4 place-items-center rounded bg-primary text-primary-content">
                      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.5">
                        <path d="m5 12 5 5 9-10" />
                      </svg>
                    </span>
                    {rotuloTermo(t)}
                  </span>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>

      {resultado.total === 0 && (
        <div role="status" className="card-papel p-6 text-center text-sm">
          {filtrando ? (
            <>
              Nada encontrado com esses filtros.{" "}
              <Link href={limpar} className="link link-primary font-bold">
                Limpar filtros
              </Link>
            </>
          ) : (
            <>
              Ainda não há oportunidades salvas. Rode <code>npm run coletar</code> (ou <code>npm run seed:demo</code>{" "}
              para dados de exemplo).
            </>
          )}
        </div>
      )}

      {resultado.totalPaginas > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Paginação">
          {resultado.pagina > 1 ? (
            <Link href={linkPagina(resultado.pagina - 1)} className="btn btn-claro btn-fofo">
              ← Anterior
            </Link>
          ) : (
            <span className="btn btn-disabled">← Anterior</span>
          )}
          <span className="text-sm font-bold text-base-content/70">
            {resultado.pagina} de {resultado.totalPaginas}
          </span>
          {resultado.pagina < resultado.totalPaginas ? (
            <Link href={linkPagina(resultado.pagina + 1)} className="btn btn-claro btn-fofo">
              Próxima →
            </Link>
          ) : (
            <span className="btn btn-disabled">Próxima →</span>
          )}
        </nav>
      )}
    </>
  );
}
