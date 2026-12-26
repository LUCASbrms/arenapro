import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import type { CriarQuadraDTO, EditarQuadraDTO } from "./quadras.schemas";

// Service: regras de negócio + acesso ao banco.
// Não conhece Express (req/res): recebe dados já validados e devolve dados ou lança AppError.

async function garantirNomeDisponivel(nome: string, idIgnorado?: number) {
  const existente = await prisma.quadra.findUnique({ where: { nome } });
  if (existente && existente.id !== idIgnorado) {
    throw new AppError(409, "NOME_EM_USO", `Já existe uma quadra com o nome "${nome}"`);
  }
}

export async function listar(incluirInativas: boolean) {
  return prisma.quadra.findMany({
    where: incluirInativas ? undefined : { ativa: true },
    orderBy: { nome: "asc" },
  });
}

export async function buscarPorId(id: number) {
  const quadra = await prisma.quadra.findUnique({ where: { id } });
  if (!quadra) {
    throw new AppError(404, "QUADRA_NAO_ENCONTRADA", `Quadra ${id} não encontrada`);
  }
  return quadra;
}

export async function criar(dados: CriarQuadraDTO) {
  await garantirNomeDisponivel(dados.nome);
  return prisma.quadra.create({ data: dados });
}

export async function editar(id: number, dados: EditarQuadraDTO) {
  await buscarPorId(id); // lança 404 se não existir
  if (dados.nome) {
    await garantirNomeDisponivel(dados.nome, id); // a própria quadra pode manter o nome
  }
  return prisma.quadra.update({ where: { id }, data: dados });
}

// Soft delete: marca como inativa em vez de apagar, para preservar o
// histórico (no futuro, reservas vão apontar para a quadra).
export async function desativar(id: number) {
  await buscarPorId(id);
  await prisma.quadra.update({ where: { id }, data: { ativa: false } });
}

// Volta a aceitar reservas e turmas novas. Idempotente: reativar uma quadra já ativa não
// muda nada e responde a quadra do mesmo jeito.
export async function reativar(id: number) {
  await buscarPorId(id); // lança 404 se não existir
  return prisma.quadra.update({ where: { id }, data: { ativa: true } });
}
