import { prisma } from "../src/lib/prisma";

// Roda antes dos testes de cada arquivo.

// Trava de segurança: os testes apagam dados, então só rodam no banco de teste.
if (!process.env.DATABASE_URL?.includes("arenapro_test")) {
  throw new Error("Os testes só podem rodar no banco arenapro_test. Use: npm test");
}

// Cada teste começa com as tabelas vazias, sem depender dos outros.
// Ordem: dos "filhos" para os "pais" por causa das FKs
// (pagamentos -> períodos -> assinaturas -> reservas -> quadras e usuários).
// A tabela "planos" NÃO é apagada: é o catálogo, inserido pela migration.
beforeEach(async () => {
  await prisma.pagamento.deleteMany();
  await prisma.periodoAssinatura.deleteMany();
  await prisma.assinatura.deleteMany();
  await prisma.reserva.deleteMany();
  await prisma.quadra.deleteMany();
  await prisma.usuario.deleteMany();
});

// Fecha a conexão com o banco para o Jest conseguir encerrar.
afterAll(async () => {
  await prisma.$disconnect();
});
