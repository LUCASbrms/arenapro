import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import type { Prisma, StatusReserva } from "../src/generated/prisma/client";
import { FUSO_ARENA, diaEmSaoPaulo, instanteEmSaoPaulo, limitesDoDia, relogioEmSaoPaulo, somarDias } from "../src/lib/fuso";
import { calcularExpiracao } from "../src/modules/reservas/reservas.service";
import { limiteParaRealizar } from "../src/modules/reservas/finalizacao";
import { HORARIO_FUNCIONAMENTO, semanaAnterior } from "../src/modules/relatorios/resumoSemanal";
import { fimDaValidade, fimDoPeriodo, inicioDoPeriodo } from "../src/modules/assinaturas/vigencia";
import { vencimentoDoPeriodo } from "../src/modules/assinaturas/inadimplencia";
import { AppError } from "../src/errors/AppError";
import { SQLSTATE, violouConstraint } from "../src/lib/erroBanco";
import * as turmasService from "../src/modules/turmas/turmas.service";
import * as aulasService from "../src/modules/turmas/aulas.service";
import { podeAlterarConfirmacao, proximasAulas } from "../src/modules/turmas/regras";

const UMA_HORA = 60 * 60 * 1000;
const UM_DIA = 24 * UMA_HORA;

async function main() {
  // Senha de demonstração (dado fictício)
  const senhaHash = await bcrypt.hash("senha123", 10);

  const usuarios = [
    { nome: "Admin Demo", email: "admin@arenapro.dev", papel: "ADMIN" as const },
    { nome: "Professor Demo", email: "professor@arenapro.dev", papel: "PROFESSOR" as const },
    { nome: "Aluno Demo", email: "aluno@arenapro.dev", papel: "ALUNO" as const },
    { nome: "Aluna Inadimplente Demo", email: "inadimplente@arenapro.dev", papel: "ALUNO" as const },
    // Sem nenhum plano: para testar o catálogo e a contratação no front.
    { nome: "Aluna Sem Plano Demo", email: "semplano@arenapro.dev", papel: "ALUNO" as const },
    // Pacote de 10 aulas com as 10 já usadas: para ver o erro "sem crédito" ao confirmar uma aula.
    { nome: "Aluno Sem Crédito Demo", email: "semcredito@arenapro.dev", papel: "ALUNO" as const },
    // Clientes das reservas da semana passada (painel do ADMIN, ver semearSemanaPassada).
    { nome: "Cliente Frequente Demo", email: "frequente@arenapro.dev", papel: "ALUNO" as const },
    { nome: "Cliente Faltoso Demo", email: "faltoso@arenapro.dev", papel: "ALUNO" as const },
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

  // Aluno sem crédito: PACOTE_10 contratado há 20 dias (validade de 60), já pago, com as 10
  // aulas usadas. Uma delas é a aula da semana passada criada mais abaixo; as outras 9 são
  // histórico resumido (dado de demonstração: não há uma confirmação para cada uma).
  const pacote10 = await prisma.plano.findUniqueOrThrow({ where: { codigo: "PACOTE_10" } });
  const semCredito = await prisma.usuario.findUniqueOrThrow({ where: { email: "semcredito@arenapro.dev" } });
  if ((await prisma.assinatura.count({ where: { alunoId: semCredito.id } })) === 0) {
    const contratadoEm = new Date(Date.now() - 20 * UM_DIA);
    const terminaEm = fimDaValidade(contratadoEm, pacote10.validadeDias!);
    await prisma.assinatura.create({
      data: {
        alunoId: semCredito.id,
        planoId: pacote10.id,
        valor: pacote10.valor,
        aulasPorPeriodo: pacote10.aulas,
        inicio: contratadoEm,
        terminaEm,
        periodos: {
          create: {
            numero: 1,
            inicio: contratadoEm,
            fim: terminaEm, // pacote: o período é a validade inteira (igual ao contratar)
            aulasIncluidas: pacote10.aulas,
            aulasUsadas: pacote10.aulas,
            valor: pacote10.valor,
            status: "PAGO",
            venceEm: vencimentoDoPeriodo(contratadoEm),
            pagamentos: {
              create: { valor: pacote10.valor, status: "PAGO", transacaoId: "sim_seed-5", pagoEm: contratadoEm },
            },
          },
        },
      },
    });
  }

  // Turmas fictícias do professor demo. Criadas pelo service (mesmas regras da API: capacidade
  // pela modalidade, vigenteDesde = agora; o vigenteDesde é recuado logo abaixo). Horários
  // escolhidos para não bater com as reservas acima; se mesmo assim houver conflito com dados
  // criados à mão, a turma é pulada com um aviso.
  const professor = await prisma.usuario.findUniqueOrThrow({ where: { email: "professor@arenapro.dev" } });
  if ((await prisma.turma.count()) === 0) {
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

  // Com vigenteDesde = agora, a turma não tem nenhuma aula passada e a chamada só seria
  // testável no navegador uma semana depois. Para a demonstração, o vigenteDesde das turmas do
  // professor demo é recuado para 30 dias atrás. Só mexe nas turmas criadas há menos de 8 dias
  // (no máximo 1 aula passada); depois do recuo elas ficam com 30 dias, então rodar o seed
  // de novo não muda nada.
  // O gatilho turmas_bloqueio_reserva valida o UPDATE: se houver reserva nesse horário no
  // último mês, a turma fica como está, com um aviso.
  const recuarPara = new Date(Date.now() - 30 * UM_DIA);
  const turmasSemPassado = await prisma.turma.findMany({
    where: { professorId: professor.id, vigenteDesde: { gt: new Date(Date.now() - 8 * UM_DIA) } },
  });
  for (const t of turmasSemPassado) {
    try {
      await prisma.turma.update({ where: { id: t.id }, data: { vigenteDesde: recuarPara } });
    } catch (erro) {
      if (!violouConstraint(erro, SQLSTATE.VIOLACAO_EXCLUSION, "turmas_conflito_com_reserva")) throw erro;
      console.warn(`Turma ${t.id}: vigenteDesde mantido (há reserva nesse horário no último mês).`);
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

  // Aula de beach tennis mais recente que já começou (até 7 dias atrás), com a aluna
  // inadimplente e o aluno sem crédito confirmados: a chamada do professor demo já abre
  // com gente para marcar.
  //
  // ATENÇÃO: gravação direta no banco, SÓ como dado de demonstração. Não passa pelo
  // aulasService.confirmar de propósito: o service (com razão) recusa confirmar uma aula que já
  // passou do prazo de 2h. Aqui gravamos o que teria acontecido se os dois tivessem confirmado
  // a tempo (mesma ideia do helper confirmacaoNoBanco dos testes). Na API, confirmação de
  // verdade só nasce pelo service.
  //
  // Idempotente: se a aula já tem linha no banco, nada é feito.
  const beachDoProfessor = await prisma.turma.findFirst({
    where: { professorId: professor.id, modalidade: "BEACH_TENNIS", ativa: true },
  });
  const agora = new Date();
  const ultimaAula = beachDoProfessor && proximasAulas(beachDoProfessor, new Date(agora.getTime() - 7 * UM_DIA), 1)[0];
  if (beachDoProfessor && ultimaAula && ultimaAula.inicio <= agora) {
    const chave = { turmaId: beachDoProfessor.id, inicio: ultimaAula.inicio };
    if (!(await prisma.aula.findUnique({ where: { turmaId_inicio: chave } }))) {
      await prisma.$transaction(async (tx) => {
        const aula = await tx.aula.create({ data: { ...chave, fim: ultimaAula.fim } });
        const confirmadaEm = new Date(ultimaAula.inicio.getTime() - UM_DIA);

        // Período de cada aluno que estava vigente na hora da aula.
        const periodoNaAula = (alunoId: number) =>
          tx.periodoAssinatura.findFirst({
            where: { assinatura: { alunoId }, inicio: { lte: ultimaAula.inicio }, fim: { gt: ultimaAula.inicio } },
          });

        // Inadimplente: gasta 1 crédito do mês, se ainda houver.
        const periodoInadimplente = await periodoNaAula(inadimplente.id);
        if (periodoInadimplente && periodoInadimplente.aulasUsadas < periodoInadimplente.aulasIncluidas) {
          await tx.periodoAssinatura.update({ where: { id: periodoInadimplente.id }, data: { aulasUsadas: { increment: 1 } } });
          await tx.confirmacao.create({
            data: { aulaId: aula.id, alunoId: inadimplente.id, periodoId: periodoInadimplente.id, confirmadaEm },
          });
        }

        // Sem crédito: esta aula já está entre as 10 usadas do pacote (não incrementa de novo).
        const periodoSemCredito = await periodoNaAula(semCredito.id);
        if (periodoSemCredito) {
          await tx.confirmacao.create({
            data: { aulaId: aula.id, alunoId: semCredito.id, periodoId: periodoSemCredito.id, confirmadaEm },
          });
        }
      });
    }
  }

  await semearSemanaPassada();

  console.log(
    "Seed concluído: 8 usuários, 3 quadras, reservas de exemplo (inclui a semana passada, no-shows e 1 jogo recém-terminado), 3 planos mensais (1 inadimplente), " +
      "1 pacote esgotado, 3 turmas e 1 aula passada com chamada aberta.",
  );
}

// Dados para o painel do dono (ADMIN): a semana passada cheia de reservas e um jogo que acabou
// de terminar. São de dois clientes fictícios próprios, para não encher o "Minhas reservas"
// do aluno demo.
//
// ATENÇÃO: gravação direta no banco, SÓ como demonstração (a API, com razão, não deixa
// reservar no passado). As constraints e os gatilhos do banco continuam valendo: um horário já
// ocupado por dados criados à mão é pulado com um aviso.
//
// Rodar de novo na mesma semana não cria nada; numa semana nova, preenche a nova "semana passada".
async function semearSemanaPassada() {
  const agora = new Date();
  const semana = semanaAnterior(agora);
  const frequente = await prisma.usuario.findUniqueOrThrow({ where: { email: "frequente@arenapro.dev" } });
  const faltoso = await prisma.usuario.findUniqueOrThrow({ where: { email: "faltoso@arenapro.dev" } });
  const clientes = { in: [frequente.id, faltoso.id] };
  const [quadra1, quadra2, quadra3] = await Promise.all(
    ["Quadra 1", "Quadra 2", "Quadra 3"].map((nome) => prisma.quadra.findUniqueOrThrow({ where: { nome } })),
  );

  // Instante de um dia (AAAA-MM-DD) e hora no relógio de Brasília.
  const as = (dia: string, hora: number) => {
    const [ano, mes, d] = dia.split("-").map(Number);
    return instanteEmSaoPaulo(ano, mes, d, hora);
  };
  // d = 0 é a segunda da semana passada, 6 é o domingo.
  const naSemana = (d: number, hora: number) => as(somarDias(semana.primeiroDia, d), hora);

  // Grava a reserva com o pagamento. Devolve false se o horário já estiver ocupado.
  async function gravar(
    quadraId: number,
    clienteId: number,
    inicio: Date,
    status: StatusReserva,
    pagamento?: Prisma.PagamentoCreateWithoutReservaInput,
  ) {
    try {
      await prisma.reserva.create({
        data: {
          quadraId,
          clienteId,
          inicio,
          fim: new Date(inicio.getTime() + UMA_HORA),
          valor: "100.00",
          status,
          expiraEm: inicio,
          pagamentos: pagamento && { create: pagamento },
        },
      });
      return true;
    } catch (erro) {
      const ocupado =
        violouConstraint(erro, SQLSTATE.VIOLACAO_EXCLUSION, "reservas_sem_sobreposicao") ||
        violouConstraint(erro, SQLSTATE.VIOLACAO_EXCLUSION, "reservas_conflito_com_turma");
      if (!ocupado) throw erro;
      return false;
    }
  }
  // Pago 6h antes do jogo, pelo gateway simulado. O id leva o horário e a quadra: único.
  const pago = (inicio: Date, quadraId: number) => ({
    valor: "100.00",
    status: "PAGO" as const,
    transacaoId: `sim_seed-${inicio.toISOString()}-q${quadraId}`,
    pagoEm: new Date(inicio.getTime() - 6 * UMA_HORA),
  });

  const jaTem = await prisma.reserva.count({
    where: { clienteId: clientes, inicio: { gte: semana.inicio, lt: semana.fim } },
  });
  if (jaTem === 0) {
    // 30 jogos pagos: 4 por dia à noite nas quadras 1 e 2, mais 2 na quadra 3. Os horários
    // não batem com os das turmas do seed (ter 19h Q3, qua 18h Q2, sáb 9h Q1).
    const jogos = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => [
      { d, hora: 18, quadraId: quadra1.id },
      { d, hora: 20, quadraId: quadra1.id },
      { d, hora: 19, quadraId: quadra2.id },
      { d, hora: 20, quadraId: quadra2.id },
    ]);
    jogos.push({ d: 0, hora: 20, quadraId: quadra3.id }, { d: 4, hora: 20, quadraId: quadra3.id });

    let pulados = 0;
    for (const jogo of jogos) {
      const inicio = naSemana(jogo.d, jogo.hora);
      const fim = new Date(inicio.getTime() + UMA_HORA);
      // O cliente faltoso não apareceu nos jogos da quadra 3; os outros aconteceram.
      const faltou = jogo.quadraId === quadra3.id;
      // Seed rodado numa segunda: o jogo de domingo à noite ainda está no prazo do no-show.
      const realizado = fim <= limiteParaRealizar(agora) ? "REALIZADA" : "CONFIRMADA";
      const gravou = await gravar(
        jogo.quadraId,
        faltou ? faltoso.id : frequente.id,
        inicio,
        faltou ? "NO_SHOW" : realizado,
        pago(inicio, jogo.quadraId),
      );
      if (!gravou) pulados++;
    }

    // Sábado 20h: paga um dia antes e cancelada 12h antes do jogo -> 50% de reembolso.
    const cancelada = naSemana(5, 20);
    await gravar(quadra3.id, frequente.id, cancelada, "CANCELADA", {
      ...pago(cancelada, quadra3.id),
      status: "ESTORNADO_PARCIAL",
      pagoEm: new Date(cancelada.getTime() - UM_DIA),
      estornadoEm: new Date(cancelada.getTime() - 12 * UMA_HORA),
      valorReembolsado: "50.00",
    });
    // Domingo 10h: ninguém pagou, expirou.
    await gravar(quadra3.id, faltoso.id, naSemana(6, 10), "EXPIRADA");

    if (pulados > 0) console.warn(`Semana passada: ${pulados} reserva(s) pulada(s) (horário já ocupado).`);
  }

  // Mensalidade paga na semana passada (quarta, 10h), para a receita não ser só de reservas.
  if ((await prisma.assinatura.count({ where: { alunoId: frequente.id } })) === 0) {
    const mensal = await prisma.plano.findUniqueOrThrow({ where: { codigo: "MENSAL_1X" } });
    const inicio = naSemana(2, 10);
    await prisma.assinatura.create({
      data: {
        alunoId: frequente.id,
        planoId: mensal.id,
        valor: mensal.valor,
        aulasPorPeriodo: mensal.aulas,
        inicio,
        periodos: {
          create: {
            numero: 1,
            inicio,
            fim: fimDoPeriodo(inicio, 1),
            aulasIncluidas: mensal.aulas,
            valor: mensal.valor,
            status: "PAGO",
            venceEm: vencimentoDoPeriodo(inicio),
            pagamentos: {
              create: { valor: mensal.valor, status: "PAGO", transacaoId: "sim_seed-6", pagoEm: inicio },
            },
          },
        },
      },
    });
  }

  // Um jogo CONFIRMADO que acabou de terminar, para testar o botão de no-show na agenda do
  // ADMIN. Só se não houver outro (ainda CONFIRMADO ou já marcado) nas últimas 24h.
  const recentes = await prisma.reserva.count({
    where: {
      clienteId: clientes,
      status: { in: ["CONFIRMADA", "NO_SHOW"] },
      fim: { gt: limiteParaRealizar(agora), lte: agora },
    },
  });
  if (recentes === 0) {
    // Última hora cheia que já terminou dentro do funcionamento (de madrugada: ontem, 22h às 23h).
    const hoje = diaEmSaoPaulo(agora);
    const { hora } = relogioEmSaoPaulo(agora);
    const inicio = hora > HORARIO_FUNCIONAMENTO.abre
      ? as(hoje, hora - 1)
      : as(somarDias(hoje, -1), HORARIO_FUNCIONAMENTO.fecha - 1);
    let gravou = false;
    for (const quadra of [quadra3, quadra2, quadra1]) {
      gravou = await gravar(quadra.id, faltoso.id, inicio, "CONFIRMADA", pago(inicio, quadra.id));
      if (gravou) break;
    }
    if (!gravou) console.warn("Jogo recém-terminado pulado: todas as quadras ocupadas nesse horário.");
  }
}

main()
  .catch((erro) => {
    console.error(erro);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
