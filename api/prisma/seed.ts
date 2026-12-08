import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { FUSO_ARENA, limitesDoDia } from "../src/lib/fuso";

const UMA_HORA = 60 * 60 * 1000;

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

  // Reservas fictícias para amanhã (dia de Brasília), para a agenda não começar vazia.
  // Só cria se o aluno demo ainda não tiver reservas: rodar o seed de novo esbarraria
  // na exclusion constraint (mesmo horário, mesma quadra).
  const aluno = await prisma.usuario.findUniqueOrThrow({ where: { email: "aluno@arenapro.dev" } });
  const quadra1 = await prisma.quadra.findUniqueOrThrow({ where: { nome: "Quadra 1" } });
  const quadra2 = await prisma.quadra.findUniqueOrThrow({ where: { nome: "Quadra 2" } });

  if ((await prisma.reserva.count({ where: { clienteId: aluno.id } })) === 0) {
    // "en-CA" formata a data como AAAA-MM-DD; timeZone garante que é o "hoje" de Brasília.
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO_ARENA }).format(new Date());
    const meiaNoiteDeAmanha = limitesDoDia(hoje).fim;
    const as = (hora: number) => new Date(meiaNoiteDeAmanha.getTime() + hora * UMA_HORA);

    await prisma.reserva.createMany({
      data: [
        { quadraId: quadra1.id, clienteId: aluno.id, inicio: as(19), fim: as(20), valor: "100.00" },
        {
          quadraId: quadra2.id,
          clienteId: aluno.id,
          inicio: as(20),
          fim: as(21),
          valor: "100.00",
          status: "CONFIRMADA",
        },
      ],
    });
  }

  console.log("Seed concluído: 3 usuários, 3 quadras e reservas de exemplo.");
}

main()
  .catch((erro) => {
    console.error(erro);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
