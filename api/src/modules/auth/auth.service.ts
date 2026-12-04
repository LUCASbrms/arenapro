import bcrypt from "bcryptjs";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { gerarToken } from "../../lib/jwt";
import type { CadastroDTO, LoginDTO } from "./auth.schemas";

// Campos que podem sair da API. O senhaHash nunca entra nesta lista.
const camposPublicos = {
  id: true,
  nome: true,
  email: true,
  papel: true,
  criadoEm: true,
} satisfies Prisma.UsuarioSelect;

const CUSTO_BCRYPT = 10; // mesmo custo usado no seed

// Hash de uma senha qualquer, usado quando o e-mail não existe no login.
// Assim o bcrypt.compare roda nos dois casos e o tempo de resposta não
// denuncia se o e-mail está cadastrado.
const HASH_FALSO = bcrypt.hashSync("senha-ficticia-so-para-comparacao", CUSTO_BCRYPT);

export async function cadastrar(dados: CadastroDTO) {
  const existente = await prisma.usuario.findUnique({ where: { email: dados.email } });
  if (existente) {
    throw new AppError(409, "EMAIL_EM_USO", "Este e-mail já está cadastrado");
  }

  const senhaHash = await bcrypt.hash(dados.senha, CUSTO_BCRYPT);

  return prisma.usuario.create({
    data: { nome: dados.nome, email: dados.email, senhaHash, papel: "ALUNO" },
    select: camposPublicos,
  });
}

export async function login({ email, senha }: LoginDTO) {
  const usuario = await prisma.usuario.findUnique({ where: { email } });
  const senhaConfere = await bcrypt.compare(senha, usuario?.senhaHash ?? HASH_FALSO);

  // Mesma resposta para e-mail inexistente e senha errada: não revela qual dos dois falhou.
  if (!usuario || !senhaConfere) {
    throw new AppError(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inválidos");
  }

  const { senhaHash: _, ...usuarioPublico } = usuario;
  return { token: gerarToken({ id: usuario.id, papel: usuario.papel }), usuario: usuarioPublico };
}

export async function buscarPorId(id: number) {
  const usuario = await prisma.usuario.findUnique({ where: { id }, select: camposPublicos });
  // Token válido de um usuário que não existe mais: trata como não autenticado.
  if (!usuario) {
    throw new AppError(401, "NAO_AUTENTICADO", "Usuário do token não encontrado");
  }
  return usuario;
}
