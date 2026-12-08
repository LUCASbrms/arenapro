import { prisma } from "../../lib/prisma";

// Service dos relatórios do ADMIN: só leitura, sem regra de escrita.

// Clientes com pelo menos 1 no-show, com a quantidade e a data do jogo mais recente
// em que não apareceram. Ordem: mais no-shows primeiro; empate por nome.
// Duas consultas: groupBy agrupa as reservas NO_SHOW por cliente (o Prisma não junta
// groupBy com include) e depois busca os clientes com select explícito, para a
// senha (senhaHash) nunca sair do banco.
export async function clientesComNoShow() {
  const grupos = await prisma.reserva.groupBy({
    by: ["clienteId"],
    where: { status: "NO_SHOW" },
    _count: { _all: true },
    _max: { inicio: true },
  });
  if (grupos.length === 0) return [];

  const clientes = await prisma.usuario.findMany({
    where: { id: { in: grupos.map((g) => g.clienteId) } },
    select: { id: true, nome: true, email: true },
  });
  const clientePorId = new Map(clientes.map((c) => [c.id, c]));

  return grupos
    .map((g) => ({
      cliente: clientePorId.get(g.clienteId)!, // FK com RESTRICT: o cliente sempre existe
      quantidade: g._count._all,
      ultimoNoShow: g._max.inicio,
    }))
    .sort((a, b) => b.quantidade - a.quantidade || a.cliente.nome.localeCompare(b.cliente.nome, "pt-BR"));
}
