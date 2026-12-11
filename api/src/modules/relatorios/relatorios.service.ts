import { prisma } from "../../lib/prisma";
import { resumoFinanceiro } from "../assinaturas/inadimplencia";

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

// RF05: alunos com mensalidade do plano mensal vencida e não paga (inadimplentes).
// Um mês vence 5 dias depois de começar; a regra está em assinaturas/inadimplencia.ts.
// Só mensais ATIVOS que ainda renovam (terminaEm null): o mensal só pode ser cancelado
// em dia, então um cancelado nunca deve nada. Pacote e avulso são pagos na contratação.
//
// Não depende do job ter criado as linhas dos meses novos: a conta usa a data da
// contratação e o último mês pago. A filtragem final é feita em memória; com muitos
// alunos, valeria gravar uma coluna "pago até" na assinatura e filtrar no próprio SQL.
// Ordem: atraso mais antigo primeiro; empate por nome. Cliente com select explícito
// (a senha nunca sai do banco).
export async function clientesInadimplentes(agora = new Date()) {
  const assinaturas = await prisma.assinatura.findMany({
    where: { status: "ATIVA", terminaEm: null, plano: { tipo: "MENSAL" } },
    select: {
      id: true,
      inicio: true,
      valor: true,
      aluno: { select: { id: true, nome: true, email: true } },
      plano: { select: { codigo: true, nome: true } },
      periodos: { where: { status: "PAGO" }, select: { numero: true }, orderBy: { numero: "desc" }, take: 1 },
    },
  });

  return assinaturas
    .map((a) => ({ a, resumo: resumoFinanceiro(a.inicio, a.periodos[0]?.numero ?? 0, agora) }))
    .filter(({ resumo }) => resumo.situacao === "INADIMPLENTE")
    .map(({ a, resumo }) => ({
      cliente: a.aluno,
      assinaturaId: a.id,
      plano: a.plano,
      mesesEmAberto: resumo.mesesEmAberto,
      valorEmAberto: a.valor.mul(resumo.mesesEmAberto).toFixed(2),
      vencidoDesde: resumo.vencimentoEmAberto!, // inadimplente sempre tem mês em aberto
    }))
    .sort(
      (x, y) =>
        x.vencidoDesde.getTime() - y.vencidoDesde.getTime() || x.cliente.nome.localeCompare(y.cliente.nome, "pt-BR"),
    );
}
