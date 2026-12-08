import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { limitesDoDia } from "../../lib/fuso";
import { SQLSTATE, violouConstraint } from "../../lib/erroBanco";
import type { Reserva, StatusReserva } from "../../generated/prisma/client";
import type { UsuarioToken } from "../../lib/jwt";
import type { CriarReservaDTO } from "./reservas.schemas";

// Service das reservas: regras de negócio + Prisma, sem Express.

const UMA_HORA_EM_MS = 60 * 60 * 1000; // RN02: duração padrão de 1 hora
const VALOR_RESERVA = "100.00"; // valor fictício; o preço não varia por horário (premissa)

// Precisa bater com o WHERE da constraint "reservas_sem_sobreposicao" na migration.
const STATUS_QUE_LIBERAM_HORARIO: StatusReserva[] = ["CANCELADA", "EXPIRADA"];
const STATUS_CANCELAVEIS: StatusReserva[] = ["PENDENTE", "CONFIRMADA"];

// valor é Decimal no banco. Na resposta vai como texto com 2 casas ("100.00"):
// dinheiro em número (float) pode perder precisão (0.1 + 0.2 !== 0.3).
function paraResposta<T extends Pick<Reserva, "valor">>(reserva: T) {
  return { ...reserva, valor: reserva.valor.toFixed(2) };
}

export async function criar(clienteId: number, { quadraId, inicio }: CriarReservaDTO) {
  const quadra = await prisma.quadra.findUnique({ where: { id: quadraId } });
  if (!quadra) {
    throw new AppError(404, "QUADRA_NAO_ENCONTRADA", `Quadra ${quadraId} não encontrada`);
  }
  if (!quadra.ativa) {
    throw new AppError(422, "QUADRA_INATIVA", `A quadra ${quadra.nome} não está disponível para reservas`);
  }
  if (inicio.getTime() <= Date.now()) {
    throw new AppError(422, "HORARIO_NO_PASSADO", "Não é possível reservar um horário que já passou");
  }
  // RN03: a arena funciona todos os dias, inclusive feriados -> sem checagem de dia/horário.

  // Sem checar conflito antes: quem garante "sem sobreposição" é a exclusion
  // constraint do banco. Uma checagem aqui teria a mesma corrida (duas requisições
  // veem o horário livre ao mesmo tempo) e duplicaria a regra.
  try {
    const reserva = await prisma.reserva.create({
      data: {
        quadraId,
        clienteId,
        inicio,
        fim: new Date(inicio.getTime() + UMA_HORA_EM_MS),
        valor: VALOR_RESERVA,
        // status (PENDENTE, RN05) e origem (MANUAL) usam o default do schema
      },
    });
    return paraResposta(reserva);
  } catch (erro) {
    if (violouConstraint(erro, SQLSTATE.VIOLACAO_EXCLUSION, "reservas_sem_sobreposicao")) {
      throw new AppError(409, "HORARIO_INDISPONIVEL", "Esta quadra já está reservada nesse horário");
    }
    throw erro; // qualquer outro erro segue para o errorHandler (500)
  }
}

export async function listarDoCliente(clienteId: number) {
  const reservas = await prisma.reserva.findMany({
    where: { clienteId },
    include: { quadra: { select: { id: true, nome: true } } },
    orderBy: { inicio: "asc" },
  });
  return reservas.map(paraResposta);
}

// Agenda de uma quadra em um dia (horário de Brasília). Só as reservas que
// ocupam o horário, e sem dados do cliente: qualquer usuário logado pode ver.
export async function listarPorQuadraEDia(quadraId: number, dia: string) {
  const quadra = await prisma.quadra.findUnique({ where: { id: quadraId } });
  if (!quadra) {
    throw new AppError(404, "QUADRA_NAO_ENCONTRADA", `Quadra ${quadraId} não encontrada`);
  }

  const limites = limitesDoDia(dia);
  return prisma.reserva.findMany({
    where: {
      quadraId,
      status: { notIn: STATUS_QUE_LIBERAM_HORARIO },
      // Sobreposição com o dia: começa antes do fim do dia E termina depois do início.
      inicio: { lt: limites.fim },
      fim: { gt: limites.inicio },
    },
    select: { id: true, quadraId: true, inicio: true, fim: true, status: true },
    orderBy: { inicio: "asc" },
  });
}

export async function cancelar(id: number, usuario: UsuarioToken) {
  const reserva = await prisma.reserva.findUnique({ where: { id } });
  if (!reserva) {
    throw new AppError(404, "RESERVA_NAO_ENCONTRADA", `Reserva ${id} não encontrada`);
  }
  if (reserva.clienteId !== usuario.id && usuario.papel !== "ADMIN") {
    throw new AppError(403, "SEM_PERMISSAO", "Você só pode cancelar as suas reservas");
  }
  if (reserva.inicio.getTime() <= Date.now()) {
    throw new AppError(409, "RESERVA_JA_INICIADA", "Não é possível cancelar uma reserva que já começou");
  }

  // updateMany com o status no WHERE: a checagem e a mudança acontecem num único
  // UPDATE no banco. Se dois cancelamentos chegarem juntos, só um altera a linha.
  const { count } = await prisma.reserva.updateMany({
    where: { id, status: { in: STATUS_CANCELAVEIS } },
    data: { status: "CANCELADA" },
  });
  if (count === 0) {
    throw new AppError(
      409,
      "RESERVA_NAO_CANCELAVEL",
      `Só reservas PENDENTE ou CONFIRMADA podem ser canceladas (status atual: ${reserva.status})`,
    );
  }

  return paraResposta(await prisma.reserva.findUniqueOrThrow({ where: { id } }));
}
