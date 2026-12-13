import type { Modalidade, StatusConfirmacao } from "../../src/generated/prisma/client";
import { prisma } from "../../src/lib/prisma";
import { diaDaSemanaIso, diaEmSaoPaulo, relogioEmSaoPaulo } from "../../src/lib/fuso";
import { capacidadeDaModalidade, DURACAO_AULA_EM_MS } from "../../src/modules/turmas/regras";

// Cenários de turmas gravados direto no banco. Sem relógio falso: para ter uma aula que
// começa "daqui a 3h" ou "começou há 2 dias", o teste cria a turma no dia da semana e na
// hora certos, com vigenteDesde no passado.

const UMA_HORA = 60 * 60 * 1000;
const UM_DIA = 24 * UMA_HORA;

// Hora cheia "n horas depois da próxima hora cheia" (n pode ser negativo).
// O fuso de Brasília tem deslocamento de horas inteiras, então hora cheia em UTC
// também é hora cheia em Brasília.
export function horaCheiaDaqui(horas: number) {
  return new Date(Math.ceil(Date.now() / UMA_HORA) * UMA_HORA + horas * UMA_HORA);
}

// Dia da semana, hora e data (AAAA-MM-DD) daquele instante no relógio de Brasília:
// o que uma turma precisa ter para dar aula exatamente nesse instante.
export function horarioDe(instante: Date) {
  const data = diaEmSaoPaulo(instante);
  return { diaSemana: diaDaSemanaIso(data), hora: relogioEmSaoPaulo(instante).hora, data };
}

type DadosTurma = {
  quadraId: number;
  professorId: number;
  aulaEm: Date; // um instante (hora cheia) em que a turma tem aula
  modalidade?: Modalidade;
  vigenteDesde?: Date; // padrão: 30 dias atrás
  capacidade?: number;
};

// Turma cuja aula cai no instante "aulaEm". Devolve a turma e a data da aula (AAAA-MM-DD).
export async function turmaNoBanco(dados: DadosTurma) {
  const { diaSemana, hora, data } = horarioDe(dados.aulaEm);
  const modalidade = dados.modalidade ?? "BEACH_TENNIS";
  const turma = await prisma.turma.create({
    data: {
      modalidade,
      professorId: dados.professorId,
      quadraId: dados.quadraId,
      diaSemana,
      hora,
      capacidade: dados.capacidade ?? capacidadeDaModalidade(modalidade),
      vigenteDesde: dados.vigenteDesde ?? new Date(Date.now() - 30 * UM_DIA),
    },
  });
  return { turma, data };
}

export async function quadraNoBanco(modalidades: Modalidade[] = ["BEACH_TENNIS", "BEACH_TENNIS_KIDS"]) {
  return prisma.quadra.create({ data: { nome: `Quadra Teste ${Math.random()}`, modalidades } });
}

// Confirmação gravada direto no banco (ex.: aula que já começou, para a chamada, ou aula
// dentro das 2h, que a API já não deixaria confirmar). Gasta o crédito do período, como a API.
export async function confirmacaoNoBanco(
  turmaId: number,
  inicio: Date,
  alunoId: number,
  periodoId: number,
  status: StatusConfirmacao = "CONFIRMADA",
) {
  const aula = await prisma.aula.upsert({
    where: { turmaId_inicio: { turmaId, inicio } },
    update: {},
    create: { turmaId, inicio, fim: new Date(inicio.getTime() + DURACAO_AULA_EM_MS) },
  });
  await prisma.periodoAssinatura.update({ where: { id: periodoId }, data: { aulasUsadas: { increment: 1 } } });
  return prisma.confirmacao.create({
    data: { aulaId: aula.id, alunoId, periodoId, status, confirmadaEm: new Date(inicio.getTime() - UM_DIA) },
  });
}
