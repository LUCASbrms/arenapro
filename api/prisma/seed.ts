import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";

async function main() {
  // Senha de demonstração (dado fictício)
  const senhaHash = await bcrypt.hash("senha123", 10);

  const usuarios = [
    { nome: "Admin Demo", email: "admin@arenapro.dev", papel: "ADMIN" as const },
    { nome: "Professor Demo", email: "professor@arenapro.dev", papel: "PROFESSOR" as const },
    { nome: "Aluno Demo", email: "aluno@arenapro.dev", papel: "ALUNO" as const },
  ];

  for (const u of usuarios) {
    await prisma.usuario.upsert({
      where: { email: u.email },
      update: {},
      create: { ...u, senhaHash },
    });
  }

  const quadras = [
    { nome: "Quadra 1", modalidades: ["BEACH_TENNIS" as const] },
    { nome: "Quadra 2", modalidades: ["VOLEI" as const, "FUTEVOLEI" as const] },
    { nome: "Quadra 3", modalidades: ["BEACH_TENNIS" as const, "FUNCIONAL" as const] },
  ];

  for (const q of quadras) {
    await prisma.quadra.upsert({
      where: { nome: q.nome },
      update: {},
      create: q,
    });
  }

  console.log("Seed concluído: 3 usuários e 3 quadras.");
}

main()
  .catch((erro) => {
    console.error(erro);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
