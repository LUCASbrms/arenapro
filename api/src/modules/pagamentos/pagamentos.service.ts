import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import type { Pagamento, Reserva } from "../../generated/prisma/client";
import type { UsuarioToken } from "../../lib/jwt";
import {
  erroDeReservaExpirada,
  estaVencida,
  paraResposta as reservaParaResposta,
  travarReserva,
  type ResultadoTransacao,
} from "../reservas/reservas.service";
import { gateway, GATEWAY_ATUAL } from "./gateway";

// Service dos pagamentos simulados.

// Decimal vira texto com 2 casas ("100.00"). valorReembolsado é null até um cancelamento.
// Exportada: os pagamentos de plano (assinaturas.service) usam o mesmo formato.
export function pagamentoParaResposta(pagamento: Pagamento) {
  return {
    ...pagamento,
    valor: pagamento.valor.toFixed(2),
    valorReembolsado: pagamento.valorReembolsado?.toFixed(2) ?? null,
  };
}

// Paga uma reserva PENDENTE do próprio cliente. Se o gateway aprovar:
// Pagamento PAGO + reserva CONFIRMADA (RN05), na mesma transação.
//
// Concorrência: tudo acontece com a linha da reserva travada (FOR UPDATE).
// - Dois pagamentos ao mesmo tempo: o segundo espera e lê CONFIRMADA -> 409.
// - Pagar x job de expiração: o UPDATE do job espera o commit e não acha mais
//   PENDENTE; ou o job vence, e o pagamento lê EXPIRADA -> 409.
// Rede de segurança no banco: índice único parcial "pagamentos_um_pago_por_reserva".
//
// Limitação consciente: a trava fica aberta durante a chamada ao gateway. Com o
// simulado isso leva microssegundos; com um gateway real (lento, com webhook) o
// fluxo viraria duas fases: Pagamento PENDENTE -> webhook -> confirmação condicional.
export async function pagar(reservaId: number, usuario: UsuarioToken) {
  const resultado = await prisma.$transaction(
    async (tx): Promise<ResultadoTransacao<{ pagamento: Pagamento; reserva: Reserva }>> => {
      const reserva = await travarReserva(tx, reservaId);
      if (!reserva) {
        throw new AppError(404, "RESERVA_NAO_ENCONTRADA", `Reserva ${reservaId} não encontrada`);
      }
      // Só o dono paga (nem o ADMIN, por enquanto).
      if (reserva.clienteId !== usuario.id) {
        throw new AppError(403, "SEM_PERMISSAO", "Você só pode pagar as suas reservas");
      }

      const agora = new Date();
      if (estaVencida(reserva, agora)) {
        // Prazo vencido, mas o job ainda não passou: corrige o status e recusa.
        // Pagar depois do prazo não é permitido: o horário pode já ser de outra pessoa.
        await tx.reserva.update({ where: { id: reservaId }, data: { status: "EXPIRADA" } });
        return { ok: false, erro: erroDeReservaExpirada() };
      }
      if (reserva.status === "EXPIRADA") throw erroDeReservaExpirada();
      if (reserva.status === "CONFIRMADA") {
        throw new AppError(409, "RESERVA_JA_PAGA", "Esta reserva já foi paga");
      }
      if (reserva.status !== "PENDENTE") {
        throw new AppError(
          409,
          "RESERVA_NAO_PAGAVEL",
          `Só reservas PENDENTE podem ser pagas (status atual: ${reserva.status})`,
        );
      }

      const cobranca = await gateway.cobrar({
        valor: reserva.valor.toFixed(2),
        referencia: `reserva-${reserva.id}`,
      });

      if (!cobranca.aprovado) {
        // Guarda a tentativa recusada (histórico) e mantém a reserva PENDENTE:
        // o cliente pode tentar de novo dentro do prazo.
        await tx.pagamento.create({
          data: {
            reservaId,
            valor: reserva.valor,
            status: "CANCELADO",
            gateway: GATEWAY_ATUAL,
            transacaoId: cobranca.transacaoId,
          },
        });
        return {
          ok: false,
          erro: new AppError(402, "PAGAMENTO_RECUSADO", `Pagamento recusado: ${cobranca.motivo}`),
        };
      }

      const pagamento = await tx.pagamento.create({
        data: {
          reservaId,
          valor: reserva.valor, // o valor vem da reserva, nunca do cliente
          status: "PAGO",
          gateway: GATEWAY_ATUAL,
          transacaoId: cobranca.transacaoId,
          pagoEm: agora,
        },
      });
      const confirmada = await tx.reserva.update({
        where: { id: reservaId },
        data: { status: "CONFIRMADA" },
      });
      return { ok: true, valor: { pagamento, reserva: confirmada } };
    },
  );

  if (!resultado.ok) throw resultado.erro;
  return {
    pagamento: pagamentoParaResposta(resultado.valor.pagamento),
    reserva: reservaParaResposta(resultado.valor.reserva),
  };
}
