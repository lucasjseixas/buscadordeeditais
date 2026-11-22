import { ImageResponse } from "next/og";
import { TITULO_SITE } from "@/lib/site";

export const alt = TITULO_SITE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Imagem de pré-visualização ao compartilhar o link (WhatsApp, LinkedIn…). */
export default function Imagem() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#f7f4ec",
          color: "#1d1b16",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 44, fontWeight: 800 }}>
          editais<span style={{ color: "#2f6f4f" }}>.</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
            Concursos de TI e meio ambiente
          </div>
          <div style={{ display: "flex", marginTop: 24, fontSize: 34, opacity: 0.75 }}>
            Editais abertos e concursos previstos no Paraná e em São Paulo, lidos todo dia nos diários oficiais.
          </div>
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 26, fontWeight: 700 }}>
          {["Tecnologia da informação", "Biologia", "Meio ambiente"].map((t) => (
            <div key={t} style={{ display: "flex", padding: "10px 22px", borderRadius: 999, background: "#2f6f4f", color: "#fff" }}>
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
