import { NOMES_UF, PREPOSICAO_UF, type Uf } from "@/lib/uf";

/**
 * Bandeirinhas dos estados, simplificadas para ~20 px (símbolos oficiais, de
 * uso livre). Desenhadas à mão em SVG: nada de imagem externa.
 */
function Parana() {
  return (
    <>
      <rect width="30" height="20" fill="#009b3a" />
      {/* Faixa branca diagonal (de baixo à esquerda para cima à direita). */}
      <polygon points="0,15.5 0,20 4.5,20 30,4.5 30,0 25.5,0" fill="#fff" />
      {/* Esfera celeste azul com a faixa branca. */}
      <circle cx="15" cy="10" r="5.2" fill="#002776" />
      <path d="M9.9,10.6 Q15,7.6 20.1,10.6" stroke="#fff" strokeWidth="1.1" fill="none" />
      <circle cx="13.4" cy="12.6" r="0.55" fill="#fff" />
      <circle cx="16.4" cy="13" r="0.55" fill="#fff" />
      <circle cx="15" cy="14.1" r="0.5" fill="#fff" />
    </>
  );
}

function SaoPaulo() {
  const listra = 20 / 13;
  return (
    <>
      <rect width="30" height="20" fill="#fff" />
      {/* 13 listras, alternando preto e branco (7 pretas). */}
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} y={i * 2 * listra} width="30" height={listra} fill="#000" />
      ))}
      {/* Cantão vermelho com o círculo branco e o mapa do Brasil em azul. */}
      <rect width="12.5" height={listra * 7} fill="#e10012" />
      <circle cx="6.25" cy={(listra * 7) / 2} r="4" fill="#fff" />
      <path d="M4.2,4.4 L7.6,3.9 L8.6,5.6 L7.4,8.1 L5.6,8.6 L4.6,7 Z" fill="#00309a" />
    </>
  );
}

function EspiritoSanto() {
  return (
    <>
      {/* Três faixas horizontais: azul, branca e rosa (o lema "Trabalha e Confia" não cabe em 20 px). */}
      <rect width="30" height="20" fill="#fff" />
      <rect width="30" height="6.7" fill="#3b6dc4" />
      <rect y="13.3" width="30" height="6.7" fill="#e8799c" />
    </>
  );
}

function MatoGrossoDoSul() {
  return (
    <>
      {/* Branco em cima, verde embaixo, faixa azul na diagonal e estrela amarela. */}
      <rect width="30" height="20" fill="#00a650" />
      <polygon points="0,0 30,0 0,20" fill="#fff" />
      <polygon points="0,20 0,13 21,0 30,0" fill="#0054a6" />
      <polygon
        points="6,3.2 6.8,5.4 9.1,5.4 7.3,6.8 8,9 6,7.6 4,9 4.7,6.8 2.9,5.4 5.2,5.4"
        fill="#ffd700"
      />
    </>
  );
}

const BANDEIRAS: Record<Uf, () => React.JSX.Element> = {
  PR: Parana,
  SP: SaoPaulo,
  ES: EspiritoSanto,
  MS: MatoGrossoDoSul,
};

export function BandeiraUf({ uf }: { uf: Uf }) {
  const nome = NOMES_UF[uf];
  return (
    <span className="inline-flex items-center" title={nome}>
      <svg
        viewBox="0 0 30 20"
        role="img"
        aria-label={`Bandeira ${PREPOSICAO_UF[uf]} ${nome}`}
        className="h-4 w-6 rounded-[3px] shadow-[0_0_0_1px_rgb(0_0_0/0.15)]"
      >
        {BANDEIRAS[uf]()}
      </svg>
    </span>
  );
}
