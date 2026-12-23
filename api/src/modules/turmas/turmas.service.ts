import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { Prisma } from "../../generated/prisma/client";
import type { Modalidade, StatusConfirmacao } from "../../generated/prisma/client";
import { SQLSTATE, violouConstraint } from "../../lib/erroBanco";
import { expirarReservasVencidas } from "../reservas/reservas.service";
import type { CriarTurmaDTO } from "./turmas.schemas";
import { capacidadeDaModalidade, podeAlterarConfirmacao, proximasAulas } from "./regras";

// Service das turmas: cadastro (ADMIN), listagem e próximas aulas. Regras + Prisma, sem Express.

// Quantas aulas o GET /turmas/:id/aulas mostra.
const AULAS_LISTADAS = 4;

// Confirmações que ocupam vaga (a desconfirmada liberou a dela).
export const STATUS_QUE_OCUPAM_VAGA: StatusConfirmacao[] = ["CONFIRMADA", "PRESENTE", "FALTOU"];

// Professor e quadra só com os campos públicos (nunca senhaHash).
const incluirResumo = {
  professor: { select: { id: true, nome: true } },
  quadra: { select: { id: true, nome: true } },
} as const;

export async function criar(dados: CriarTurmaDTO) {
  const quadra = await prisma.quadra.findUnique({ where: { id: dados.quadraId } });
  if (!quadra) {
    throw new AppError(404, "QUADRA_NAO_ENCONTRADA", `Quadra ${dados.quadraId} não encontrada`);
  }
  if (!quadra.ativa) {
    throw new AppError(422, "QUADRA_INATIVA", `A quadra ${quadra.nome} não está disponível`);
  }
  if (!quadra.modalidades.includes(dados.modalidade)) {
    throw new AppError(
      422,
      "MODALIDADE_NAO_ATENDIDA",
      `A quadra ${quadra.nome} não atende a modalidade ${dados.modalidade}`,
    );
  }
  const professor = await prisma.usuario.findUnique({ where: { id: dados.professorId } });
  if (!professor || professor.papel !== "PROFESSOR") {
    throw new AppError(422, "PROFESSOR_INVALIDO", `O usuário ${dados.professorId} não é um professor`);
  }

  // Uma PENDENTE vencida que o job ainda não marcou contaria como ocupando o horário
  // no gatilho do banco. Expira as desta quadra antes de inserir (igual ao criar reserva).
  const agora = new Date();
  await expirarReservasVencidas(agora, { quadraId: dados.quadraId });

  // Sem checar conflito antes: quem garante é o banco (índice único entre turmas e
  // gatilho entre turma e reserva). Uma checagem aqui teria a mesma corrida.
  try {
    return await prisma.turma.create({
      data: {
        ...dados,
        capacidade: capacidadeDaModalidade(dados.modalidade),
        vigenteDesde: agora,
      },
      include: incluirResumo,
    });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      throw new AppError(409, "HORARIO_INDISPONIVEL", "Já existe uma turma nesta quadra neste dia e horário");
    }
    if (violouConstraint(erro, SQLSTATE.VIOLACAO_EXCLUSION, "turmas_conflito_com_reserva")) {
      throw new AppError(
        409,
        "HORARIO_INDISPONIVEL",
        "Há reservas nesta quadra no dia e horário da turma; cancele-as ou escolha outro horário",
      );
    }
    throw erro;
  }
}

export async function listar(filtro: { modalidade?: Modalidade }) {
  return prisma.turma.findMany({
    where: { ativa: true, ...filtro },
    include: incluirResumo,
    orderBy: [{ diaSemana: "asc" }, { hora: "asc" }, { id: "asc" }],
  });
}

// Turmas ativas do professor logado (GET /turmas/minhas). O professorId vem sempre do
// token (nunca da URL), então um professor não consegue listar as turmas de outro.
export async function listarDoProfessor(professorId: number) {
  return prisma.turma.findMany({
    where: { ativa: true, professorId },
    include: incluirResumo,
    orderBy: [{ diaSemana: "asc" }, { hora: "asc" }, { id: "asc" }],
  });
}

// Turma ativa ou 404. Usada aqui e pelo aulas.service.
export async function buscarAtiva(id: number) {
  const turma = await prisma.turma.findUnique({ where: { id } });
  if (!turma || !turma.ativa) {
    throw new AppError(404, "TURMA_NAO_ENCONTRADA", `Turma ${id} não encontrada`);
  }
  return turma;
}

// As próximas aulas da turma com as vagas que sobram e se o usuário já confirmou.
// As aulas só existem no banco depois da primeira confirmação; as outras são calculadas
// a partir da turma (um GET não grava).
export async function listarAulas(turmaId: number, usuarioId: number) {
  const turma = await buscarAtiva(turmaId);
  const agora = new Date();
  const calculadas = proximasAulas(turma, agora, AULAS_LISTADAS);

  const salvas = await prisma.aula.findMany({
    where: { turmaId, inicio: { in: calculadas.map((a) => a.inicio) } },
    include: {
      confirmacoes: { where: { status: { in: STATUS_QUE_OCUPAM_VAGA } }, select: { alunoId: true } },
    },
  });

  return calculadas.map((aula) => {
    const salva = salvas.find((s) => s.inicio.getTime() === aula.inicio.getTime());
    const confirmados = salva?.confirmacoes ?? [];
    return {
      data: aula.data,
      inicio: aula.inicio,
      fim: aula.fim,
      capacidade: turma.capacidade,
      vagasRestantes: turma.capacidade - confirmados.length,
      euConfirmei: confirmados.some((c) => c.alunoId === usuarioId),
      // Ainda dá para confirmar ou desconfirmar (até 2h antes).
      confirmacaoAberta: podeAlterarConfirmacao(aula.inicio, agora),
    };
  });
}
