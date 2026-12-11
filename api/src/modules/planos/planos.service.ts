import { prisma } from "../../lib/prisma";

// Service do catálogo de planos de aula: só leitura. As linhas vêm da migration *_planos.
// Criar e editar planos pelo ADMIN ficou para depois (decisão de escopo).

export async function listarAtivos() {
  const planos = await prisma.plano.findMany({
    where: { ativo: true },
    select: { id: true, codigo: true, nome: true, tipo: true, aulas: true, validadeDias: true, valor: true },
    orderBy: { id: "asc" },
  });
  // Decimal vira texto com 2 casas ("120.00"), como nas reservas.
  return planos.map((p) => ({ ...p, valor: p.valor.toFixed(2) }));
}
