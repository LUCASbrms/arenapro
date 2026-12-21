import { useId, type InputHTMLAttributes } from "react";

// Campo de formulário com rótulo ligado ao input (htmlFor/id): clicar no rótulo foca o campo,
// o leitor de tela lê o nome e os testes encontram o campo por getByLabelText.

type Props = InputHTMLAttributes<HTMLInputElement> & { rotulo: string };

export function Campo({ rotulo, ...resto }: Props) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-stone-700">
        {rotulo}
      </label>
      <input
        id={id}
        className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-base focus:border-mar-600 focus:outline-none focus:ring-2 focus:ring-mar-200"
        {...resto}
      />
    </div>
  );
}
