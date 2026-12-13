import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { Prisma } from "../../generated/prisma/client";
import type { Aula, Confirmacao, Turma } from "../../generated/prisma/client";
import type { UsuarioToken } from "../../lib/jwt";
import { diaEmSaoPaulo } from "../../lib/fuso";
import { garantirPeriodos } from "../assinaturas/assinaturas.service";
import { estaVigente } from "../assinaturas/vigencia";
import type { ChamadaDTO } from "./turmas.schemas";
import { buscarAtiva, STATUS_QUE_OCUPAM_VAGA } from "./turmas.service";
import { chamadaLiberada, DURACAO_AULA_EM_MS, inicioDaAula, podeAlterarConfirmacao } from "./regras";

// Service das aulas: confirmação de presença (RN04), consumo de créditos do plano e
// chamada do professor (RF03). Regras + Prisma, sem Express.
//
// Concorrência: TODA operação numa aula começa travando a linha da aula
// (SELECT ... FOR UPDATE). A ordem das travas é sempre aula -> período -> confirmação,
// então duas operações nunca esperam uma pela outra em ordem trocada (sem deadlock).
//   - Última vaga disputada por dois alunos: o segundo espera a trava da aula, conta de
//     novo e recebe 409 AULA_LOTADA.
//   - Último crédito gasto em duas aulas ao mesmo tempo (aulas diferentes, travas
//     diferentes): o desconto do crédito é um UPDATE condicional
//     ("aulas_usadas < aulas_incluidas"). O segundo espera a trava da linha do período,
//     o Postgres reavalia o WHERE com o valor já gravado e nada muda -> 409 SEM_CREDITO,
//     e a transação inteira é desfeita. O CHECK "periodos_aulas_validas" é a rede de segurança.
//   - Clique duplo na mesma aula: barrado pela trava da aula; o índice único parcial
//     "confirmacoes_uma_por_aluno_na_aula" é a rede de segurança.

type AulaLocalizada = { turma: Turma; dia: string; inicio: Date };

// Turma ativa + início da aula daquele dia, ou erro.
async function localizarAula(turmaId: number, dia: string): Promise<AulaLocalizada> {
  const turma = await buscarAtiva(turmaId);
  const inicio = inicioDaAula(turma, dia);
  if (!inicio) {
    throw new AppError(422, "AULA_INEXISTENTE", `A turma ${turmaId} não tem aula em ${dia}`);
  }
  return { turma, dia, inicio };
}

// SELECT ... FOR UPDATE na linha da aula (mesmo padrão do travarReserva).
// criarSeFaltar: a aula só vira linha no banco na primeira confirmação. O createMany com
// skipDuplicates (ON CONFLICT DO NOTHING) em cima do UNIQUE (turma_id, inicio) deixa duas
// confirmações simultâneas criarem a "mesma" aula sem erro: uma insere, a outra não faz nada.
async function travarAula(
  tx: Prisma.TransactionClient,
  { turma, inicio }: AulaLocalizada,
  criarSeFaltar: boolean,
): Promise<Aula | null> {
  if (criarSeFaltar) {
    await tx.aula.createMany({
      data: [{ turmaId: turma.id, inicio, fim: new Date(inicio.getTime() + DURACAO_AULA_EM_MS) }],
      skipDuplicates: true,
    });
  }
  const linhas = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM aulas WHERE turma_id = ${turma.id} AND inicio = ${inicio} FOR UPDATE`;
  if (linhas.length === 0) return null;
  // Lida depois da trava, dentro da mesma transação: vem o estado mais recente.
  return tx.aula.findUnique({ where: { id: linhas[0].id } });
}

function confirmacaoParaResposta(confirmacao: Confirmacao, aula: Aula) {
  return {
    id: confirmacao.id,
    turmaId: aula.turmaId,
    aulaId: aula.id,
    data: diaEmSaoPaulo(aula.inicio),
    inicio: aula.inicio,
    fim: aula.fim,
    status: confirmacao.status,
    periodoId: confirmacao.periodoId,
    confirmadaEm: confirmacao.confirmadaEm,
    desconfirmadaEm: confirmacao.desconfirmadaEm,
  };
}

function erroDePrazo() {
  return new AppError(
    409,
    "PRAZO_CONFIRMACAO_ENCERRADO",
    "Só é possível confirmar ou desconfirmar presença até 2h antes do início da aula",
  );
}

// ---------------------------------------------------------------------------
// Confirmação de presença (só ALUNO, garantido na rota)
// ---------------------------------------------------------------------------

// Confirmar = ocupar 1 vaga e gastar 1 crédito do período vigente do plano.
// O crédito só vale para aulas que começam antes do fim desse período (RN08: créditos não
// passam para o período seguinte nem valem depois que o plano vence).
// Inadimplente confirma normalmente (sem bloqueio): mês PENDENTE também dá créditos.
export async function confirmar(alunoId: number, turmaId: number, dia: string) {
  const localizada = await localizarAula(turmaId, dia);

  const { confirmacao, aula, saldo } = await prisma.$transaction(async (tx) => {
    const agora = new Date();
    if (!podeAlterarConfirmacao(localizada.inicio, agora)) throw erroDePrazo();

    const aula = (await travarAula(tx, localizada, true))!;

    const jaConfirmada = await tx.confirmacao.findFirst({
      where: { aulaId: aula.id, alunoId, status: { in: STATUS_QUE_OCUPAM_VAGA } },
    });
    if (jaConfirmada) {
      throw new AppError(409, "JA_CONFIRMADO", "Você já confirmou presença nesta aula");
    }

    const ocupadas = await tx.confirmacao.count({
      where: { aulaId: aula.id, status: { in: STATUS_QUE_OCUPAM_VAGA } },
    });
    if (ocupadas >= localizada.turma.capacidade) {
      throw new AppError(409, "AULA_LOTADA", "Não há mais vagas nesta aula");
    }

    // Plano vigente do aluno (no máximo 1 ATIVA, pelo índice único). A regra de vigência
    // vale na hora: ATIVA com terminaEm no passado não conta, mesmo antes do job.
    const assinatura = await tx.assinatura.findFirst({ where: { alunoId, status: "ATIVA" }, include: { plano: true } });
    if (!assinatura || !estaVigente(assinatura, agora)) {
      throw new AppError(422, "SEM_PLANO_ATIVO", "Você precisa de um plano de aulas vigente para confirmar presença");
    }
    // O mês novo do mensal pode ainda não ter sido criado pelo job: cria aqui se faltar.
    await garantirPeriodos(tx, assinatura, agora);
    const periodo = await tx.periodoAssinatura.findFirst({
      where: { assinaturaId: assinatura.id, inicio: { lte: agora }, fim: { gt: agora } },
    });
    if (!periodo) {
      throw new AppError(422, "SEM_PLANO_ATIVO", "Você precisa de um plano de aulas vigente para confirmar presença");
    }
    if (localizada.inicio.getTime() >= periodo.fim.getTime()) {
      throw new AppError(
        422,
        "AULA_FORA_DO_PERIODO",
        "Os créditos do período atual do seu plano só valem para aulas que começam antes do fim dele",
      );
    }

    // Desconto atômico do crédito: só muda a linha se ainda houver saldo.
    // aulasIncluidas não muda depois de criado o período, por isso pode vir da leitura acima.
    const { count } = await tx.periodoAssinatura.updateMany({
      where: { id: periodo.id, aulasUsadas: { lt: periodo.aulasIncluidas } },
      data: { aulasUsadas: { increment: 1 } },
    });
    if (count === 0) {
      throw new AppError(409, "SEM_CREDITO", "Você não tem créditos de aula no período atual do seu plano");
    }

    let confirmacao: Confirmacao;
    try {
      confirmacao = await tx.confirmacao.create({
        data: { aulaId: aula.id, alunoId, periodoId: periodo.id, confirmadaEm: agora },
      });
    } catch (erro) {
      if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
        throw new AppError(409, "JA_CONFIRMADO", "Você já confirmou presença nesta aula");
      }
      throw erro;
    }

    const atualizado = await tx.periodoAssinatura.findUniqueOrThrow({ where: { id: periodo.id } });
    return { confirmacao, aula, saldo: atualizado.aulasIncluidas - atualizado.aulasUsadas };
  });

  return { confirmacao: confirmacaoParaResposta(confirmacao, aula), saldo };
}

// Desconfirmar até 2h antes: libera a vaga e devolve o crédito ao período de onde saiu.
// Esse período ainda vale: a aula começa antes do fim dele (regra do confirmar) e a
// desconfirmação acontece antes da aula.
export async function desconfirmar(alunoId: number, turmaId: number, dia: string) {
  const localizada = await localizarAula(turmaId, dia);

  const { confirmacao, aula, saldo } = await prisma.$transaction(async (tx) => {
    const agora = new Date();
    if (!podeAlterarConfirmacao(localizada.inicio, agora)) throw erroDePrazo();

    const aula = await travarAula(tx, localizada, false);
    const atual = aula
      ? await tx.confirmacao.findFirst({ where: { aulaId: aula.id, alunoId, status: "CONFIRMADA" } })
      : null;
    if (!aula || !atual) {
      throw new AppError(409, "NAO_CONFIRMADO", "Você não tem presença confirmada nesta aula");
    }

    const confirmacao = await tx.confirmacao.update({
      where: { id: atual.id },
      data: { status: "DESCONFIRMADA", desconfirmadaEm: agora },
    });
    const periodo = await tx.periodoAssinatura.update({
      where: { id: atual.periodoId },
      data: { aulasUsadas: { decrement: 1 } },
    });
    return { confirmacao, aula, saldo: periodo.aulasIncluidas - periodo.aulasUsadas };
  });

  return { confirmacao: confirmacaoParaResposta(confirmacao, aula), saldo };
}

// ---------------------------------------------------------------------------
// Chamada (RF03)
// ---------------------------------------------------------------------------

async function montarChamada(localizada: AulaLocalizada, db: Prisma.TransactionClient = prisma) {
  const aula = await db.aula.findUnique({
    where: { turmaId_inicio: { turmaId: localizada.turma.id, inicio: localizada.inicio } },
    include: {
      confirmacoes: {
        where: { status: { in: STATUS_QUE_OCUPAM_VAGA } },
        include: { aluno: { select: { id: true, nome: true } } }, // nunca senhaHash
        orderBy: { aluno: { nome: "asc" } },
      },
    },
  });
  return {
    turmaId: localizada.turma.id,
    data: localizada.dia,
    inicio: localizada.inicio,
    fim: new Date(localizada.inicio.getTime() + DURACAO_AULA_EM_MS),
    capacidade: localizada.turma.capacidade,
    // Sem linha da aula = ninguém confirmou.
    alunos: (aula?.confirmacoes ?? []).map((c) => ({
      confirmacaoId: c.id,
      aluno: c.aluno,
      status: c.status, // CONFIRMADA (ainda sem chamada), PRESENTE ou FALTOU
      chamadaEm: c.chamadaEm,
    })),
  };
}

// Lista de confirmados da aula. Professor da turma ou ADMIN (o papel é checado na rota;
// aqui, que o professor é o desta turma).
export async function verChamada(usuario: UsuarioToken, turmaId: number, dia: string) {
  const localizada = await localizarAula(turmaId, dia);
  if (usuario.papel === "PROFESSOR" && localizada.turma.professorId !== usuario.id) {
    throw new AppError(403, "SEM_PERMISSAO", "Só o professor da turma vê a chamada desta aula");
  }
  return montarChamada(localizada);
}

// O professor da turma marca PRESENTE ou FALTOU, a partir do início da aula.
// Pode corrigir depois (PRESENTE <-> FALTOU). O crédito continua gasto nos dois casos:
// quem faltou não recebe de volta. Tudo ou nada: um aluno que não confirmou -> 422 e
// nenhuma marcação é gravada.
export async function registrarChamada(usuario: UsuarioToken, turmaId: number, dia: string, dados: ChamadaDTO) {
  const localizada = await localizarAula(turmaId, dia);
  if (localizada.turma.professorId !== usuario.id) {
    throw new AppError(403, "SEM_PERMISSAO", "Só o professor da turma faz a chamada");
  }
  const agora = new Date();
  if (!chamadaLiberada(localizada.inicio, agora)) {
    throw new AppError(409, "AULA_NAO_COMECOU", "A chamada só pode ser feita depois que a aula começa");
  }

  return prisma.$transaction(async (tx) => {
    const aula = await travarAula(tx, localizada, false);
    for (const { alunoId, situacao } of dados.presencas) {
      const confirmacao = aula
        ? await tx.confirmacao.findFirst({ where: { aulaId: aula.id, alunoId, status: { in: STATUS_QUE_OCUPAM_VAGA } } })
        : null;
      if (!confirmacao) {
        throw new AppError(422, "ALUNO_NAO_CONFIRMADO", `O aluno ${alunoId} não confirmou presença nesta aula`);
      }
      await tx.confirmacao.update({ where: { id: confirmacao.id }, data: { status: situacao, chamadaEm: agora } });
    }
    return montarChamada(localizada, tx);
  });
}
