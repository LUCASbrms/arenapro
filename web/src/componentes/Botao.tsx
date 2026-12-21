import type { ButtonHTMLAttributes } from "react";

// Botão padrão do app. Altura mínima de 44px: tamanho confortável para o dedo no celular (RNF02).

const variantes = {
  primario: "bg-mar-600 text-white hover:bg-mar-700 disabled:bg-stone-300",
  secundario: "border border-stone-300 bg-white text-stone-800 hover:bg-areia-50 disabled:text-stone-400",
  perigo: "border border-red-300 bg-white text-red-700 hover:bg-red-50 disabled:text-stone-400",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variante?: keyof typeof variantes };

export function Botao({ variante = "primario", className = "", type = "button", ...resto }: Props) {
  return (
    <button
      type={type}
      className={`min-h-11 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${variantes[variante]} ${className}`}
      {...resto}
    />
  );
}
