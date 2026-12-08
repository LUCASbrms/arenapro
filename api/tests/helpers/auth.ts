import type { Papel } from "../../src/generated/prisma/client";
import { prisma } from "../../src/lib/prisma";
import { gerarToken } from "../../src/lib/jwt";

// Contador para gerar e-mails únicos: permite criar dois usuários
// do mesmo papel no mesmo teste (ex.: dois alunos disputando um horário).
let contador = 0;

// Cria um usuário fictício com o papel pedido direto no banco e devolve
// o usuário e o header de autorização pronto.
// (O fluxo completo de cadastro + login é testado em auth.test.ts.)
export async function usuarioDoPapel(papel: Papel) {
  contador += 1;
  const usuario = await prisma.usuario.create({
    data: {
      nome: `${papel} Teste ${contador}`,
      email: `${papel.toLowerCase()}${contador}@teste.dev`,
      senhaHash: "hash-ficticio-nao-usado-neste-teste",
      papel,
    },
  });
  const token = gerarToken({ id: usuario.id, papel: usuario.papel });
  return { usuario, header: { Authorization: `Bearer ${token}` } };
}

// Atalho para quando o teste só precisa do header (rotas protegidas).
export async function headerDoPapel(papel: Papel) {
  return (await usuarioDoPapel(papel)).header;
}
