/** Leitura e validação dos filtros vindos da URL (?ver=&q=&area=&uf=&municipio=&tipo=&dias=&pagina=). */
import { AREAS, type Area } from "@/lib/ti";
import { ehUf, type Uf } from "@/lib/uf";

export interface FiltrosBusca {
  /** true = aba "Previstos" (concursos ainda sem edital); senão, editais abertos. */
  previstos?: boolean;
  /** Texto livre. Aceita aspas e "-palavra" (websearch_to_tsquery). */
  q?: string;
  /** Área das vagas (TI, biologia/eng. ambiental). Sem área = todas. */
  area?: Area;
  uf?: Uf;
  municipio?: string;
  tipo?: "concurso" | "processo_seletivo";
  /** Só oportunidades publicadas nos últimos N dias. */
  dias?: number;
  pagina?: number;
}

export type ParamsUrl = { [chave: string]: string | string[] | undefined };

/** Opções do filtro de data mostradas na tela; outros valores são ignorados. */
export const OPCOES_DIAS = [7, 30, 90] as const;

const MAX_TEXTO = 200;
const MAX_PAGINA = 10_000;

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

/** Inteiro positivo dentro de [1, max], ou undefined. Rejeita "Infinity", "1e9", "-3", "2.5"… */
function inteiro(v: string | undefined, max: number): number | undefined {
  if (!v || !/^\d{1,6}$/.test(v)) return undefined;
  const n = Number(v);
  return n >= 1 && n <= max ? n : undefined;
}

export function lerFiltros(sp: ParamsUrl): FiltrosBusca {
  const tipo = um(sp.tipo);
  const area = um(sp.area);
  const uf = um(sp.uf)?.toUpperCase();
  const dias = inteiro(um(sp.dias), 3650);
  return {
    previstos: um(sp.ver) === "previstos" || undefined,
    q: um(sp.q)?.slice(0, MAX_TEXTO),
    area: area && Object.hasOwn(AREAS, area) ? (area as Area) : undefined,
    uf: ehUf(uf) ? uf : undefined,
    municipio: um(sp.municipio)?.slice(0, MAX_TEXTO),
    tipo: tipo === "concurso" || tipo === "processo_seletivo" ? tipo : undefined,
    dias: dias && (OPCOES_DIAS as readonly number[]).includes(dias) ? dias : undefined,
    pagina: inteiro(um(sp.pagina), MAX_PAGINA) ?? 1,
  };
}

/** Monta a URL da página `p` mantendo os demais filtros. */
export function urlPagina(filtros: FiltrosBusca, p: number): string {
  const qs = new URLSearchParams();
  if (filtros.previstos) qs.set("ver", "previstos");
  if (filtros.q) qs.set("q", filtros.q);
  if (filtros.area) qs.set("area", filtros.area);
  if (filtros.uf) qs.set("uf", filtros.uf);
  if (filtros.municipio) qs.set("municipio", filtros.municipio);
  if (filtros.tipo) qs.set("tipo", filtros.tipo);
  if (filtros.dias) qs.set("dias", String(filtros.dias));
  if (p > 1) qs.set("pagina", String(p));
  const s = qs.toString();
  return s ? `/?${s}` : "/";
}
