import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import { BotaoTema } from "./botao-tema";
import "./globals.css";

/** Texto: feita para leitura fácil (trechos longos de edital). */
const fonteTexto = Atkinson_Hyperlegible_Next({
  variable: "--font-texto",
  subsets: ["latin", "latin-ext"],
});

/** Títulos: grotesca larga e pesada. */
const fonteTitulo = Bricolage_Grotesque({
  variable: "--font-titulo",
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Concursos TI e Meio Ambiente — PR e SP",
  description: "Concursos públicos e processos seletivos com vagas de TI, biologia e meio ambiente no Paraná e em São Paulo, atualizados diariamente.",
};

/** Aplica o tema salvo antes da primeira pintura (evita piscar no tema errado). */
const SCRIPT_TEMA = `try{var t=localStorage.getItem("tema");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: o script acima muda data-theme antes do React hidratar.
    <html
      lang="pt-BR"
      className={`${fonteTexto.variable} ${fonteTitulo.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="fundo-grade min-h-full text-base-content">
        <nav className="sticky top-0 z-10 border-b border-base-300 bg-[var(--grade-bg)]/85 backdrop-blur">
          <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4">
            <Link href="/" className="titulo-display text-2xl">
              editais<span className="text-primary">.</span>
            </Link>
            <div className="flex items-center gap-1">
              <span className="hidden text-sm font-bold text-base-content/70 sm:inline">Paraná · São Paulo</span>
              <BotaoTema />
            </div>
          </div>
        </nav>
        {children}
        <footer className="mx-auto w-full max-w-5xl px-4 py-10 text-xs text-base-content/60">
          Dados dos diários oficiais municipais (AMP, Querido Diário) e do PNCP. Confira sempre o edital original antes
          de se inscrever.
        </footer>
      </body>
    </html>
  );
}
