import { InadimplentesDoPainel, NoShowsDoPainel } from "../painel/Relatorios";
import { ResumoDaSemana } from "../painel/ResumoDaSemana";

// Tela inicial do dono (ADMIN): o resumo da semana em cima e os dois relatórios embaixo.
// Cada bloco faz a própria busca: enquanto a IA escreve o texto do resumo (até 10s), os
// relatórios já aparecem, e o erro de um não derruba os outros.
export function Painel() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold">Painel</h1>
      <ResumoDaSemana />
      <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-6">
        <InadimplentesDoPainel />
        <NoShowsDoPainel />
      </div>
    </div>
  );
}
