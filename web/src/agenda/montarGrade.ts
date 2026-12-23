import type { HorarioDaTurma, ReservaDaAgenda } from "../api/tipos";
import { diaDaSemanaIso, instanteEmSaoPaulo } from "../lib/fuso";

// Monta os horários de um dia de uma quadra, a partir do que a API devolveu.
// Função pura (recebe o "agora"): fácil de testar, sem tela e sem rede.

// Horário de funcionamento fictício: 7h às 23h, no relógio de Brasília.
// Precisa bater com HORARIO_FUNCIONAMENTO da API (api/src/modules/relatorios/resumoSemanal.ts).
// O último jogo começa às 22h (cada reserva dura 1h, RN02).
export const HORARIO_FUNCIONAMENTO = { abre: 7, fecha: 23 } as const;

const UMA_HORA_EM_MS = 60 * 60 * 1000;

export type EstadoHorario = "livre" | "ocupado" | "aula" | "passou";

export type Horario = {
  hora: number; // relógio de Brasília (7 a 22)
  inicio: Date;
  estado: EstadoHorario;
};

type Entrada = {
  quadraId: number;
  dia: string; // AAAA-MM-DD de Brasília
  reservas: ReservaDaAgenda[]; // as que ocupam o horário (a API já tira as liberadas)
  turmas: HorarioDaTurma[];
  agora: Date;
};

export function montarGrade({ quadraId, dia, reservas, turmas, agora }: Entrada): Horario[] {
  const diaSemana = diaDaSemanaIso(dia);
  const horarios: Horario[] = [];

  for (let hora = HORARIO_FUNCIONAMENTO.abre; hora < HORARIO_FUNCIONAMENTO.fecha; hora++) {
    const inicio = instanteEmSaoPaulo(dia, hora);
    const fim = new Date(inicio.getTime() + UMA_HORA_EM_MS);

    horarios.push({ hora, inicio, estado: estadoDoHorario(hora, inicio, fim) });
  }
  return horarios;

  function estadoDoHorario(hora: number, inicio: Date, fim: Date): EstadoHorario {
    // Já começou ou passou: a API recusa reserva no passado.
    if (inicio.getTime() <= agora.getTime()) return "passou";

    // Reserva ocupa se os intervalos [inicio, fim) se cruzam (vale para qualquer duração).
    const temReserva = reservas.some(
      (r) => new Date(r.inicio).getTime() < fim.getTime() && new Date(r.fim).getTime() > inicio.getTime(),
    );
    if (temReserva) return "ocupado";

    // A aula da turma ocupa a quadra (RN09): mesma quadra, mesmo dia da semana e hora,
    // e só a partir de quando a turma passou a valer (vigenteDesde).
    const temAula = turmas.some(
      (t) =>
        t.quadra.id === quadraId &&
        t.diaSemana === diaSemana &&
        t.hora === hora &&
        inicio.getTime() >= new Date(t.vigenteDesde).getTime(),
    );
    return temAula ? "aula" : "livre";
  }
}
