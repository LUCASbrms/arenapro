import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { quadraLivreNoHorario } from "../reservas/reservas.service";
import { clienteIa } from "./cliente";
import { registrarFalhaIa } from "./cliente/ClienteIa";
import { pedidoInterpretadoSchema } from "./ia.schemas";
import { horarioDoPedido } from "./interpretacao";
import { consumirLimiteDaIa } from "./limiteIa";
import { montarContextoReserva } from "./prompts";

// Service da IA: regras + Prisma, sem Express.
//
// Divisão de responsabilidades na reserva em linguagem natural:
// - IA: só lê o texto e preenche campos (dia, hora, duração, quadra, modalidade).
// - Nosso código: valida com Zod, converte com fuso.ts, aplica RN02/RN06, escolhe a
//   quadra e verifica a disponibilidade.
// - Nada é gravado: quem cria a reserva é o POST /reservas, depois que o aluno confirma.

export function erroIaIndisponivel() {
  return new AppError(
    503,
    "IA_INDISPONIVEL",
    "O assistente de reservas está indisponível no momento. Faça a reserva pelo formulário.",
  );
}

export async function interpretarReserva(texto: string, usuarioId: number, agora = new Date()) {
  const quadras = await prisma.quadra.findMany({
    where: { ativa: true },
    select: { id: true, nome: true, modalidades: true },
    orderBy: { id: "asc" },
  });
  if (quadras.length === 0) {
    throw new AppError(422, "NENHUMA_QUADRA_ATIVA", "Não há quadras disponíveis para reserva");
  }

  // 1) Pergunta à IA. Qualquer falha (limite de uso, desligada, timeout, recusa, corte, erro) -> 503.
  let bruto: unknown;
  try {
    consumirLimiteDaIa(usuarioId, agora);
    bruto = await clienteIa.interpretarPedidoDeReserva(montarContextoReserva(texto, agora, quadras));
  } catch (erro) {
    registrarFalhaIa("interpretar reserva", erro);
    throw erroIaIndisponivel();
  }

  // 2) Valida de novo com Zod: a resposta da IA não é confiável.
  const resultado = pedidoInterpretadoSchema.safeParse(bruto);
  if (!resultado.success) {
    registrarFalhaIa("interpretar reserva", new Error("resposta fora do schema"));
    throw erroIaIndisponivel();
  }
  const pedido = resultado.data;

  // A quadra precisa ser uma das que mandamos (a IA não pode inventar um id).
  const quadraCitada = pedido.quadraId === null ? null : quadras.find((q) => q.id === pedido.quadraId);
  if (quadraCitada === undefined) {
    registrarFalhaIa("interpretar reserva", new Error("quadraId fora da lista"));
    throw erroIaIndisponivel();
  }

  // 3) Regras de horário (pode lançar 422 NAO_ENTENDI, DURACAO_NAO_SUPORTADA...).
  const { inicio, fim } = horarioDoPedido(pedido, agora);

  // 4) Quadras candidatas: a citada; senão as que atendem a modalidade; senão todas.
  let candidatas = quadraCitada ? [quadraCitada] : quadras;
  if (pedido.modalidade) {
    const modalidade = pedido.modalidade;
    candidatas = candidatas.filter((q) => q.modalidades.includes(modalidade));
    if (candidatas.length === 0) {
      throw new AppError(
        422,
        "MODALIDADE_NAO_ATENDIDA",
        quadraCitada
          ? `A ${quadraCitada.nome} não atende essa modalidade`
          : "Nenhuma quadra atende essa modalidade",
      );
    }
  }

  // 5) Primeira candidata livre; se nenhuma estiver, propõe a primeira como indisponível.
  for (const quadra of candidatas) {
    if (await quadraLivreNoHorario(quadra.id, inicio, fim, agora)) {
      return proposta(quadra, inicio, fim, true);
    }
  }
  return proposta(candidatas[0], inicio, fim, false);
}

// Nenhum texto livre da IA vai na resposta: só dados que o nosso código montou.
// "reserva" é o body pronto para o POST /reservas (null se o horário está ocupado).
function proposta(quadra: { id: number; nome: string }, inicio: Date, fim: Date, disponivel: boolean) {
  return {
    quadra: { id: quadra.id, nome: quadra.nome },
    inicio,
    fim,
    disponivel,
    reserva: disponivel ? { quadraId: quadra.id, inicio: inicio.toISOString(), origem: "IA" as const } : null,
  };
}
