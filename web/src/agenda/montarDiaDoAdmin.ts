import type { Quadra, ReservaDoAdmin, Turma } from "../api/tipos";
import { inicioDaAula } from "../chamada/aulasDaChamada";

// Junta, por quadra, tudo o que ocupa o dia: os jogos (GET /reservas/agenda) e as aulas das
// turmas (GET /turmas, RN09), em ordem de horário. A API não tem uma agenda única, então o
// front junta as duas listas, como na agenda do aluno. Função pura, testada sem tela.

const UMA_HORA_EM_MS = 60 * 60 * 1000;

export type ItemDoDia =
  | { tipo: "jogo"; inicio: Date; fim: Date; reserva: ReservaDoAdmin }
  | { tipo: "aula"; inicio: Date; fim: Date; turma: Turma };

export type QuadraNoDia = { quadra: Quadra; itens: ItemDoDia[] };

type Entrada = { dia: string; quadras: Quadra[]; turmas: Turma[]; reservas: ReservaDoAdmin[] };

export function montarDiaDoAdmin({ dia, quadras, turmas, reservas }: Entrada): QuadraNoDia[] {
  return quadras
    .map((quadra) => {
      const jogos: ItemDoDia[] = reservas
        .filter((r) => r.quadra.id === quadra.id)
        .map((reserva) => ({ tipo: "jogo", inicio: new Date(reserva.inicio), fim: new Date(reserva.fim), reserva }));

      const aulas: ItemDoDia[] = turmas.flatMap((turma) => {
        if (turma.quadra.id !== quadra.id) return [];
        const inicio = inicioDaAula(turma, dia); // null: outro dia da semana ou antes do vigenteDesde
        return inicio ? [{ tipo: "aula" as const, inicio, fim: new Date(inicio.getTime() + UMA_HORA_EM_MS), turma }] : [];
      });

      const itens = [...jogos, ...aulas].sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
      return { quadra, itens };
    })
    // Quadra desativada só aparece se ainda tiver algo marcado (desativar não cancela nada).
    .filter(({ quadra, itens }) => quadra.ativa || itens.length > 0);
}
