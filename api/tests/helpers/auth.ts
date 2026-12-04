import type { Papel } from "../../src/generated/prisma/client";
import { prisma } from "../../src/lib/prisma";
import { gerarToken } from "../../src/lib/jwt";

// Cria um usuário fictício com o papel pedido direto no banco e devolve
// o header de autorização pronto. Usado nos testes de rotas protegidas.
// (O fluxo completo de cadastro + login é testado em auth.test.ts.)
export async function headerDoPapel(papel: Papel) {
  const usuario = await prisma.usuario.create({
    data: {
      nome: `${papel} Teste`,
      email: `${papel.toLowerCase()}@teste.dev`,
      senhaHash: "hash-ficticio-nao-usado-neste-teste",
      papel,
    },
  });
  const token = gerarToken({ id: usuario.id, papel: usuario.papel });
  return { Authorization: `Bearer ${token}` };
}
