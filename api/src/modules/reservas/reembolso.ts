import { Prisma } from "../../generated/prisma/client";

// Reembolso por faixa de antecedência ao cancelar uma reserva já paga (CONFIRMADA).
// Valores fictícios (premissa, ver docs/requisitos.md):
//   antecedência >= 24h        -> 100%
//   2h <= antecedência < 24h   -> 50%
//   antecedência < 2h          -> 0% (cancela, mas o dinheiro fica com a arena)
// Os limites são inclusivos para cima: exatamente 24h dá 100% e exatamente 2h dá 50%.
//
// Função pura: não lê o relógio nem o banco. Quem chama passa o "agora", e por isso
// os testes conseguem conferir os limites exatos (24h, 24h - 1ms...) sem relógio falso.

const UMA_HORA_EM_MS = 60 * 60 * 1000;
export const VINTE_QUATRO_HORAS_EM_MS = 24 * UMA_HORA_EM_MS;
export const DUAS_HORAS_EM_MS = 2 * UMA_HORA_EM_MS;

export type Reembolso = {
  percentual: 0 | 50 | 100;
  valor: string; // em reais, com 2 casas ("50.00"), como os outros valores da API
};

export function percentualDeReembolso(inicio: Date, agora: Date): Reembolso["percentual"] {
  const antecedencia = inicio.getTime() - agora.getTime();
  if (antecedencia >= VINTE_QUATRO_HORAS_EM_MS) return 100;
  if (antecedencia >= DUAS_HORAS_EM_MS) return 50;
  return 0;
}

export function calcularReembolso(valorPago: Prisma.Decimal | string, inicio: Date, agora: Date): Reembolso {
  const percentual = percentualDeReembolso(inicio, agora);
  // Conta em Decimal (nada de float) e corta para centavos PARA BAIXO: o reembolso
  // nunca passa da porcentagem (50% de 99.99 = 49.995 -> 49.99).
  const valor = new Prisma.Decimal(valorPago)
    .mul(percentual)
    .div(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
  return { percentual, valor: valor.toFixed(2) };
}
