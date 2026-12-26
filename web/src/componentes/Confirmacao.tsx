import type { ReactNode } from "react";
import { Botao } from "./Botao";

// Segundo passo das ações do ADMIN que não têm volta fácil (marcar no-show, desativar quadra,
// criar turma): explica a consequência e só então mostra o botão que faz.

type Props = {
  children: ReactNode;
  acao: string;
  acaoEmAndamento: string;
  perigo?: boolean;
  ocupado: boolean;
  onConfirmar: () => void;
  onVoltar: () => void;
};

export function Confirmacao({ children, acao, acaoEmAndamento, perigo = false, ocupado, onConfirmar, onVoltar }: Props) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-areia-200 bg-areia-50 p-3">
      <div className="text-sm">{children}</div>
      <div className="flex gap-2">
        <Botao variante={perigo ? "perigo" : "primario"} className="flex-1" onClick={onConfirmar} disabled={ocupado}>
          {ocupado ? acaoEmAndamento : acao}
        </Botao>
        <Botao variante="secundario" className="flex-1" onClick={onVoltar} disabled={ocupado}>
          Voltar
        </Botao>
      </div>
    </div>
  );
}
