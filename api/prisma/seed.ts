import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { FUSO_ARENA, limitesDoDia } from "../src/lib/fuso";
import { calcularExpiracao } from "../src/modules/reservas/reservas.service";
import { fimDoPeriodo, inicioDoPeriodo } from "../src/modules/assinaturas/vigencia";
import { vencimentoDoPeriodo } from "../src/modules/assinaturas/inadimplencia";
import { AppError } from "../src/errors/AppError";
import * as turmasService from "../src/modules/turmas/turmas.service";
import * as aulasService from "../src/modules/turmas/aulas.service";
import { podeAlterarConfirmacao, proximasAulas } from "../src/modules/turmas/regras";

const UMA_HORA = 60 * 60 * 1000;

async function main() {
  // Senha de demonstração (dado fictício)
  const senhaHash = await bcrypt.hash("senha123", 10);

  const usuarios = [
    { nome: "Admin Demo", email: "admin@arenapro.dev", papel: "ADMIN" as const },
    { nome: "Professor Demo", email: "professor@arenapro.dev", papel: "PROFESSOR" as const },
    { nome: "Aluno Demo", email: "aluno@arenapro.dev", papel: "ALUNO" as const },
    { nome: "Aluna Inadimplente Demo", email: "inadimplente@arenapro.dev", papel: "ALUNO" as const },
  ];

  for (const u of usuarios) {
    await prisma.usuario.upsert({
      where: { email: u.email },
      update: {},
      create: { ...u, senhaHash },
    });
  }

  const quadras = [
    { nome: "Quadra 1", modalidades: ["BEACH_TENNIS" as const, "BEACH_TENNIS_KIDS" as const] },
    { nome: "Quadra 2", modalidades: ["VOLEI" as const, "FUTEVOLEI" as const] },
    { nome: "Quadra 3", modalidades: ["BEACH_TENNIS" as const, "FUNCIONAL" as const] },
  ];

  // update das modalidades: um banco criado antes do BEACH_TENNIS_KIDS também recebe a modalidade nova.
  for (const q of quadras) {
    await prisma.quadra.upsert({
      where: { nome: q.nome },
      update: { modalidades: q.modalidades },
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

    const agora = new Date();

    // PENDENTE: tem 30 min para ser paga (depois o job a marca como EXPIRADA).
    await prisma.reserva.create({
      data: {
        quadraId: quadra1.id,
        clienteId: aluno.id,
        inicio: as(19),
        fim: as(20),
        valor: "100.00",
        expiraEm: calcularExpiracao(agora, as(19)),
      },
    });

    // CONFIRMADA: já paga, então tem um Pagamento PAGO (gateway simulado).
    await prisma.reserva.create({
      data: {
        quadraId: quadra2.id,
        clienteId: aluno.id,
        inicio: as(20),
        fim: as(21),
        valor: "100.00",
        status: "CONFIRMADA",
        expiraEm: calcularExpiracao(agora, as(20)),
        pagamentos: {
          create: { valor: "100.00", status: "PAGO", transacaoId: "sim_seed-1", pagoEm: agora },
        },
      },
    });

    // NO_SHOW: ontem às 19h (Brasília) o aluno demo não apareceu. O pagamento continua
    // PAGO (no-show não tem reembolso). Serve para o GET /relatorios/no-shows não começar vazio.
    const ontemAs = (hora: number) => as(hora - 48);
    await prisma.reserva.create({
      data: {
        quadraId: quadra1.id,
        clienteId: aluno.id,
        inicio: ontemAs(19),
        fim: ontemAs(20),
        valor: "100.00",
        status: "NO_SHOW",
        expiraEm: ontemAs(19),
        pagamentos: {
          create: { valor: "100.00", status: "PAGO", transacaoId: "sim_seed-2", pagoEm: ontemAs(12) },
        },
      },
    });
  }

  // Planos de aula. O catálogo já vem da migration; aqui só as assinaturas de exemplo.
  // Só cria se o aluno ainda não tiver assinaturas (o índice único permite 1 ATIVA por aluno).
  const mensal1x = await prisma.plano.findUniqueOrThrow({ where: { codigo: "MENSAL_1X" } });
  const mensal2x = await prisma.plano.findUniqueOrThrow({ where: { codigo: "MENSAL_2X" } });
  const inadimplente = await prisma.usuario.findUniqueOrThrow({ where: { email: "inadimplente@arenapro.dev" } });

  // Aluno demo: MENSAL_1X contratado agora, 1º mês pago (em dia).
  if ((await prisma.assinatura.count({ where: { alunoId: aluno.id } })) === 0) {
    const agora = new Date();
    await prisma.assinatura.create({
      data: {
        alunoId: aluno.id,
        planoId: mensal1x.id,
        valor: mensal1x.valor,
        aulasPorPeriodo: mensal1x.aulas,
        inicio: agora,
        periodos: {
          create: {
            numero: 1,
            inicio: agora,
            fim: fimDoPeriodo(agora, 1),
            aulasIncluidas: mensal1x.aulas,
            valor: mensal1x.valor,
            status: "PAGO",
            venceEm: vencimentoDoPeriodo(agora),
            pagamentos: {
              create: { valor: mensal1x.valor, status: "PAGO", transacaoId: "sim_seed-3", pagoEm: agora },
            },
          },
        },
      },
    });
  }

  // Aluna inadimplente: MENSAL_2X contratado há 40 dias. O 1º mês foi pago; o 2º começou há
  // uns 10 dias, passou dos 5 de tolerância e está em aberto. Aparece no GET /relatorios/inadimplentes.
  if ((await prisma.assinatura.count({ where: { alunoId: inadimplente.id } })) === 0) {
    const contratadaEm = new Date(Date.now() - 40 * 24 * UMA_HORA);
    await prisma.assinatura.create({
      data: {
        alunoId: inadimplente.id,
        planoId: mensal2x.id,
        valor: mensal2x.valor,
        aulasPorPeriodo: mensal2x.aulas,
        inicio: contratadaEm,
        periodos: {
          create: [1, 2].map((numero) => {
            const inicio = inicioDoPeriodo(contratadaEm, numero);
            return {
              numero,
              inicio,
              fim: fimDoPeriodo(contratadaEm, numero),
              aulasIncluidas: mensal2x.aulas,
              valor: mensal2x.valor,
              status: numero === 1 ? ("PAGO" as const) : ("PENDENTE" as const),
              venceEm: vencimentoDoPeriodo(inicio),
              pagamentos:
                numero === 1
                  ? { create: { valor: mensal2x.valor, status: "PAGO" as const, transacaoId: "sim_seed-4", pagoEm: inicio } }
                  : undefined,
            };
          }),
        },
      },
    });
  }

  // Turmas fictícias do professor demo. Criadas pelo service (mesmas regras da API: capacidade
  // pela modalidade, vigenteDesde = agora). Horários escolhidos para não bater com as reservas
  // acima; se mesmo assim houver conflito com dados criados à mão, a turma é pulada com um aviso.
  if ((await prisma.turma.count()) === 0) {
    const professor = await prisma.usuario.findUniqueOrThrow({ where: { email: "professor@arenapro.dev" } });
    const quadra3 = await prisma.quadra.findUniqueOrThrow({ where: { nome: "Quadra 3" } });
    const turmas = [
      { modalidade: "BEACH_TENNIS" as const, quadraId: quadra3.id, diaSemana: 2, hora: 19 }, // terça 19h
      { modalidade: "BEACH_TENNIS_KIDS" as const, quadraId: quadra1.id, diaSemana: 6, hora: 9 }, // sábado 9h
      { modalidade: "VOLEI" as const, quadraId: quadra2.id, diaSemana: 3, hora: 18 }, // quarta 18h
    ];
    for (const t of turmas) {
      try {
        await turmasService.criar({ ...t, professorId: professor.id });
      } catch (erro) {
        if (!(erro instanceof AppError)) throw erro;
        console.warn(`Turma ${t.modalidade} (dia ${t.diaSemana}, ${t.hora}h) pulada: ${erro.message}`);
      }
    }
  }

  // Aluno demo confirmado na próxima aula de beach tennis em que a confirmação ainda está aberta.
  // Pelo service: gasta 1 crédito do plano, como na API.
  if ((await prisma.confirmacao.count({ where: { alunoId: aluno.id } })) === 0) {
    const beach = await prisma.turma.findFirst({ where: { modalidade: "BEACH_TENNIS", ativa: true } });
    const agora = new Date();
    const proxima = beach && proximasAulas(beach, agora, 2).find((a) => podeAlterarConfirmacao(a.inicio, agora));
    if (beach && proxima) {
      try {
        await aulasService.confirmar(aluno.id, beach.id, proxima.data);
      } catch (erro) {
        if (!(erro instanceof AppError)) throw erro;
        console.warn(`Confirmação de exemplo pulada: ${erro.message}`);
      }
    }
  }

  console.log(
    "Seed concluído: 4 usuários, 3 quadras, reservas de exemplo (inclui 1 no-show), 2 planos mensais (1 inadimplente) e 3 turmas.",
  );
}

main()
  .catch((erro) => {
    console.error(erro);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
