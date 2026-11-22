/**
 * Insere alguns registros FICTÍCIOS para ver a interface funcionando sem
 * depender da API externa: `npm run seed:demo`. Eles ficam marcados com
 * fonte "demo"; apague com: DELETE FROM oportunidades WHERE fonte = 'demo';
 */
import { executarColeta, dataBrasilia } from "@/lib/coleta";
import type { Fonte } from "@/lib/fontes";

const demo: Fonte = {
  nome: "demo",
  async coletar() {
    const exemplos = [
      ["Curitiba", "4106902", "concurso", ["analista de sistemas", "banco de dados"]],
      ["Londrina", "4113700", "processo_seletivo", ["tecnico em informatica"]],
      ["Maringá", "4115200", "concurso", ["programador", "tecnologia da informacao"]],
      ["Ponta Grossa", "4119905", "concurso", ["suporte tecnico"]],
    ] as const;
    const itens = exemplos.map(([municipio, ibge, tipo, termos], i) => ({
      fonte: "demo",
      idExterno: `demo-${i}`,
      titulo: `[DEMO] ${tipo === "concurso" ? "Concurso público" : "Processo seletivo"} com vagas de TI em ${municipio}`,
      tipo,
      orgao: `Prefeitura de ${municipio}`,
      municipio,
      uf: "PR" as const,
      codigoIbge: ibge,
      dataPublicacao: dataBrasilia(-i),
      url: "https://queridodiario.org.br/",
      trecho: `Registro fictício para demonstração. Edital de ${tipo === "concurso" ? "concurso público" : "processo seletivo"} com vagas para ${termos.join(", ")}.`,
      termosTi: [...termos],
    }));
    return { itens, avisos: [], interrompida: false };
  },
};

executarColeta({ desde: dataBrasilia(-7), ate: dataBrasilia() }, [demo]).then((r) => {
  console.table(r);
  process.exit(0);
});
