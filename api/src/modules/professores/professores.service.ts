import { prisma } from "../../lib/prisma";

// Professores para o ADMIN escolher ao criar uma turma. O select explícito devolve só o que o
// formulário precisa: e-mail e senhaHash nunca saem do banco.
export async function listar() {
  return prisma.usuario.findMany({
    where: { papel: "PROFESSOR" },
    select: { id: true, nome: true },
    orderBy: [{ nome: "asc" }, { id: "asc" }],
  });
}
