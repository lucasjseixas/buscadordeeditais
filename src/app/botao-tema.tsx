"use client";

import { useSyncExternalStore } from "react";

type Tema = "light" | "dark";
const CHAVE = "tema";

/** Tema em uso: o escolhido (data-theme no <html>) ou, sem escolha, o do sistema. */
function temaAtual(): Tema {
  const escolhido = document.documentElement.dataset.theme;
  if (escolhido === "light" || escolhido === "dark") return escolhido;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function assinar(avisar: () => void) {
  const observador = new MutationObserver(avisar);
  observador.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const midia = matchMedia("(prefers-color-scheme: dark)");
  midia.addEventListener("change", avisar);
  return () => {
    observador.disconnect();
    midia.removeEventListener("change", avisar);
  };
}

/**
 * Alterna claro/escuro e lembra a escolha (localStorage). Sem escolha, segue o
 * sistema. O script em layout.tsx aplica o tema salvo antes da pintura.
 */
export function BotaoTema() {
  // No servidor não se sabe o tema: null mostra o botão sem ícone até hidratar.
  const tema = useSyncExternalStore<Tema | null>(assinar, temaAtual, () => null);
  const proximo: Tema = tema === "dark" ? "light" : "dark";

  function alternar() {
    document.documentElement.dataset.theme = proximo;
    try {
      localStorage.setItem(CHAVE, proximo);
    } catch {
      // modo privado/armazenamento bloqueado: vale só nesta visita
    }
  }

  return (
    <button
      type="button"
      onClick={alternar}
      className="btn btn-ghost btn-circle"
      aria-label={proximo === "dark" ? "Usar tema escuro" : "Usar tema claro"}
      title={proximo === "dark" ? "Tema escuro" : "Tema claro"}
    >
      {tema === "dark" ? (
        // sol: volta para o claro
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : tema === "light" ? (
        // lua: vai para o escuro
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      ) : (
        <span className="h-5 w-5" />
      )}
    </button>
  );
}
