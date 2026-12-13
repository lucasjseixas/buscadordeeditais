import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { DESCRICAO_SITE, NOME_SITE, TITULO_SITE, URL_SITE } from "@/lib/site";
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
  metadataBase: URL_SITE,
  title: TITULO_SITE,
  description: DESCRICAO_SITE,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: NOME_SITE,
    title: TITULO_SITE,
    description: DESCRICAO_SITE,
  },
  twitter: { card: "summary_large_image", title: TITULO_SITE, description: DESCRICAO_SITE },
  authors: [{ name: "LJAS", url: "https://github.com/lucasjseixas" }],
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
        <footer className="mx-auto flex w-full max-w-5xl flex-col gap-3 border-t border-base-300 px-4 py-10 text-xs text-base-content/60 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl">
            Dados dos diários oficiais municipais (AMP, Querido Diário), estaduais (PR e SP), da União e do PNCP. Este site não é oficial:{" "}
            <strong>confira sempre o edital original</strong> antes de se inscrever.
          </p>
          <a
            href="https://github.com/lucasjseixas"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-bold hover:text-primary"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
            </svg>
            Desenvolvido por LJAS
          </a>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
