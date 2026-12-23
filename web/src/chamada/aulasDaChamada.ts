import type { HorarioDaTurma } from "../api/tipos";
import { diaDaSemanaIso, diaEmSaoPaulo, instanteEmSaoPaulo, somarDias } from "../lib/fuso";

// Quais aulas o professor pode escolher na tela "Minhas turmas": as 2 últimas que já
// começaram (para fazer ou corrigir a chamada) e as 2 próximas (para ver quem confirmou).
//
// Por que calcular aqui? O GET /turmas/:id/aulas só devolve aulas futuras, e a chamada só
// abre no início da aula. A turma já diz tudo o que é preciso (dia da semana, hora e
// vigenteDesde): é a mesma regra do inicioDaAula da API (api/src/modules/turmas/regras.ts),
// escrita de novo porque o front não importa código da API.
// Função pura (recebe o "agora"): testada nos limites em aulasDaChamada.test.ts.

export type AulaDaChamada = {
  data: string; // AAAA-MM-DD de Brasília (vai na URL da chamada)
  inicio: Date;
  comecou: boolean; // true = a chamada já está aberta
};

const QUANTAS_PASSADAS = 2;
const QUANTAS_PROXIMAS = 2;

// Início da aula da turma naquele dia, ou null se a turma não tem aula nesse dia
// (outro dia da semana, ou antes do vigenteDesde).
export function inicioDaAula(turma: HorarioDaTurma, dia: string): Date | null {
  if (diaDaSemanaIso(dia) !== turma.diaSemana) return null;
  const inicio = instanteEmSaoPaulo(dia, turma.hora);
  return inicio.getTime() >= new Date(turma.vigenteDesde).getTime() ? inicio : null;
}

// Em ordem cronológica: [passadas..., próximas...].
export function aulasDaChamada(turma: HorarioDaTurma, agora: Date): AulaDaChamada[] {
  const hoje = diaEmSaoPaulo(agora);
  const passadas: AulaDaChamada[] = [];
  const proximas: AulaDaChamada[] = [];

  // Para trás, a partir de hoje (a aula de hoje conta como passada se já começou).
  // Uma aula por semana: 7 dias por aula pedida, mais uma semana de folga.
  for (let i = 0; i <= 7 * (QUANTAS_PASSADAS + 1) && passadas.length < QUANTAS_PASSADAS; i++) {
    const dia = somarDias(hoje, -i);
    const inicio = inicioDaAula(turma, dia);
    if (inicio && inicio.getTime() <= agora.getTime()) passadas.push({ data: dia, inicio, comecou: true });
  }

  // Para frente, também a partir de hoje (a aula de hoje que ainda não começou é a próxima).
  for (let i = 0; i <= 7 * (QUANTAS_PROXIMAS + 1) && proximas.length < QUANTAS_PROXIMAS; i++) {
    const dia = somarDias(hoje, i);
    const inicio = inicioDaAula(turma, dia);
    if (inicio && inicio.getTime() > agora.getTime()) proximas.push({ data: dia, inicio, comecou: false });
  }

  return [...passadas.reverse(), ...proximas];
}
