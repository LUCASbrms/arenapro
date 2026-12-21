import type { ReactNode } from "react";

// Caixa de mensagem. Erro usa role="alert" (o leitor de tela anuncia na hora);
// sucesso e informação usam role="status" (anúncio educado, sem interromper).

const estilos = {
  erro: "border-red-200 bg-red-50 text-red-800",
  sucesso: "border-mar-200 bg-mar-50 text-mar-800",
  info: "border-areia-300 bg-areia-100 text-stone-800",
};

export function Aviso({ tipo, children }: { tipo: keyof typeof estilos; children: ReactNode }) {
  return (
    <div role={tipo === "erro" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${estilos[tipo]}`}>
      {children}
    </div>
  );
}
