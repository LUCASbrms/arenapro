import type { CodigoPlano } from "../../src/generated/prisma/client";
import { prisma } from "../../src/lib/prisma";
import { adicionarMeses, fimDaValidade, fimDoPeriodo, inicioDoPeriodo } from "../../src/modules/assinaturas/vigencia";
import { vencimentoDoPeriodo } from "../../src/modules/assinaturas/inadimplencia";

// Cenários de assinatura gravados direto no banco, com datas no passado.
// Sem relógio falso: para simular "o mês 2 começou há 10 dias", o teste grava a
// contratação um mês e 10 dias atrás.

const UM_DIA = 24 * 60 * 60 * 1000;

// Instante de "n meses e x dias atrás" (no relógio de Brasília, como os períodos).
// Ex.: mesesAtras(1, 10) = contratação cujo mês 2 começou há (pelo menos) 10 dias.
export function mesesAtras(meses: number, dias = 0) {
  return adicionarMeses(new Date(Date.now() - dias * UM_DIA), -meses);
}

export function diasAtras(dias: number) {
  return new Date(Date.now() - dias * UM_DIA);
}

type Opcoes = {
  inicio?: Date;
  pagos?: number; // quantos períodos (do 1 em diante) estão PAGO. Padrão: 1
  criados?: number; // quantos períodos existem no banco (os além dos pagos ficam PENDENTE). Padrão: = pagos
  terminaEm?: Date | null; // padrão: validade (pacote) ou null (mensal)
  status?: "ATIVA" | "ENCERRADA";
};

export async function assinaturaNoBanco(alunoId: number, codigo: CodigoPlano, opcoes: Opcoes = {}) {
  const plano = await prisma.plano.findUniqueOrThrow({ where: { codigo } });
  const inicio = opcoes.inicio ?? new Date();
  const pagos = opcoes.pagos ?? 1;
  const criados = opcoes.criados ?? pagos;
  const ehPacote = plano.tipo === "PACOTE";
  const terminaEm =
    opcoes.terminaEm !== undefined ? opcoes.terminaEm : ehPacote ? fimDaValidade(inicio, plano.validadeDias!) : null;

  return prisma.assinatura.create({
    data: {
      alunoId,
      planoId: plano.id,
      valor: plano.valor,
      aulasPorPeriodo: plano.aulas,
      inicio,
      terminaEm,
      status: opcoes.status ?? "ATIVA",
      periodos: {
        create: Array.from({ length: criados }, (_, i) => {
          const numero = i + 1;
          const inicioPeriodo = inicioDoPeriodo(inicio, numero);
          return {
            numero,
            inicio: inicioPeriodo,
            fim: ehPacote ? fimDaValidade(inicio, plano.validadeDias!) : fimDoPeriodo(inicio, numero),
            aulasIncluidas: plano.aulas,
            valor: plano.valor,
            status: numero <= pagos ? ("PAGO" as const) : ("PENDENTE" as const),
            venceEm: vencimentoDoPeriodo(inicioPeriodo),
          };
        }),
      },
    },
    include: { periodos: { orderBy: { numero: "asc" } } },
  });
}
