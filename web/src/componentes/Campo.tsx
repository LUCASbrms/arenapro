import { useId, type InputHTMLAttributes } from "react";

// Campo de formulário com rótulo ligado ao input (htmlFor/id): clicar no rótulo foca o campo,
// o leitor de tela lê o nome e os testes encontram o campo por getByLabelText.
// Com "erro", a mensagem aparece embaixo do campo e fica ligada a ele: aria-invalid diz que
// está errado e aria-describedby diz qual texto explica o porquê.

type Props = InputHTMLAttributes<HTMLInputElement> & { rotulo: string; erro?: string };

export function Campo({ rotulo, erro, ...resto }: Props) {
  const id = useId();
  const idDoErro = `${id}-erro`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-stone-700">
        {rotulo}
      </label>
      <input
        id={id}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? idDoErro : undefined}
        className={`min-h-11 rounded-xl border bg-white px-3 text-base focus:border-mar-600 focus:outline-none focus:ring-2 focus:ring-mar-200 ${
          erro ? "border-red-500" : "border-stone-300"
        }`}
        {...resto}
      />
      {erro && <MensagemDoCampo id={idDoErro}>{erro}</MensagemDoCampo>}
    </div>
  );
}

// Também usada por grupos que não são um <input> (ex.: a lista de modalidades da quadra).
export function MensagemDoCampo({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} role="alert" className="text-sm text-red-700">
      {children}
    </p>
  );
}
