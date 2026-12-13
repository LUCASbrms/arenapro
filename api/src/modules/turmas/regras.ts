import type { Modalidade } from "../../generated/prisma/client";
import { diaDaSemanaIso, diaEmSaoPaulo, instanteEmSaoPaulo, somarDias } from "../../lib/fuso";

// Regras puras das turmas e aulas (premissas fictícias, ver docs/requisitos.md).
// Recebem o "agora" como parâmetro: os testes conferem os limites exatos sem relógio falso.

const UMA_HORA_EM_MS = 60 * 60 * 1000;

// Cada aula dura 1 hora.
export const DURACAO_AULA_EM_MS = UMA_HORA_EM_MS;

// Confirmar e desconfirmar presença: até 2h antes do início da aula.
export const PRAZO_CONFIRMACAO_EM_MS = 2 * UMA_HORA_EM_MS;

// Capacidade da turma: 8 alunos, 6 no beach tennis kids. Copiada para a turma na criação.
export function capacidadeDaModalidade(modalidade: Modalidade) {
  return modalidade === "BEACH_TENNIS_KIDS" ? 6 : 8;
}

// Até quando dá para confirmar ou desconfirmar: exatamente 2h antes ainda pode,
// 1 ms depois já não (mesma convenção do reembolso: "exatamente 2h ainda dá 50%").
export function podeAlterarConfirmacao(inicioAula: Date, agora: Date) {
  return agora.getTime() <= inicioAula.getTime() - PRAZO_CONFIRMACAO_EM_MS;
}

// A chamada é liberada no instante em que a aula começa (e continua liberada depois,
// para o professor poder corrigir).
export function chamadaLiberada(inicioAula: Date, agora: Date) {
  return agora.getTime() >= inicioAula.getTime();
}

type HorarioDaTurma = { diaSemana: number; hora: number; vigenteDesde: Date };

// Início da aula da turma no dia informado (AAAA-MM-DD, dia de Brasília), ou null se
// não existe aula nesse dia: o dia da semana não é o da turma, ou a aula começaria
// antes de a turma existir (vigenteDesde). Mesma regra do gatilho no banco.
export function inicioDaAula(turma: HorarioDaTurma, dia: string): Date | null {
  if (diaDaSemanaIso(dia) !== turma.diaSemana) return null;
  const [ano, mes, d] = dia.split("-").map(Number);
  const inicio = instanteEmSaoPaulo(ano, mes, d, turma.hora);
  return inicio.getTime() >= turma.vigenteDesde.getTime() ? inicio : null;
}

// As próximas aulas da turma que ainda não começaram (inicio > agora), em ordem.
// Parte do dia de hoje em Brasília e anda de dia em dia até achar o dia da semana da turma;
// depois pula de 7 em 7 dias.
export function proximasAulas(turma: HorarioDaTurma, agora: Date, quantidade: number) {
  const aulas: { data: string; inicio: Date; fim: Date }[] = [];
  let dia = diaEmSaoPaulo(agora);
  while (aulas.length < quantidade) {
    const inicio = inicioDaAula(turma, dia);
    if (inicio && inicio.getTime() > agora.getTime()) {
      aulas.push({ data: dia, inicio, fim: new Date(inicio.getTime() + DURACAO_AULA_EM_MS) });
      dia = somarDias(dia, 7);
    } else {
      dia = somarDias(dia, 1);
    }
  }
  return aulas;
}
