import type { ReactNode } from "react";

// Moldura das telas de quem ainda não entrou (login e cadastro): coluna estreita e centralizada.
export function TelaDeEntrada({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-6 py-10">
      <div className="text-center">
        <p className="text-2xl font-bold text-mar-700">ArenaPro</p>
        <p className="text-sm text-stone-600">Quadras de areia, reservas em poucos toques</p>
      </div>
      <h1 className="text-xl font-semibold">{titulo}</h1>
      {children}
    </main>
  );
}
