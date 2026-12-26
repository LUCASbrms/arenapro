import { useId, type SelectHTMLAttributes } from "react";

// Lista de opções (<select>) com rótulo, no mesmo visual do Campo. Começa em "Escolha…",
// que não pode ser enviado (required + value vazio).

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  rotulo: string;
  opcoes: { valor: string | number; texto: string }[];
};

export function Selecao({ rotulo, opcoes, ...resto }: Props) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-stone-700">
        {rotulo}
      </label>
      <select
        id={id}
        className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-base focus:border-mar-600 focus:outline-none focus:ring-2 focus:ring-mar-200 disabled:bg-stone-100 disabled:text-stone-400"
        {...resto}
      >
        <option value="">Escolha…</option>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </div>
  );
}
