// Formato das respostas da API que o front usa. Datas chegam como texto ISO em UTC
// ("2026-12-22T22:00:00.000Z") e valores em reais como texto com 2 casas ("100.00").

export type Papel = "ADMIN" | "PROFESSOR" | "ALUNO";

export type Usuario = {
  id: number;
  nome: string;
  email: string;
  papel: Papel;
};

export type Modalidade = "VOLEI" | "FUTEVOLEI" | "BEACH_TENNIS" | "FUNCIONAL" | "BEACH_TENNIS_KIDS";

export type Quadra = {
  id: number;
  nome: string;
  modalidades: Modalidade[];
  coberta: boolean;
  ativa: boolean;
};

export type StatusReserva = "PENDENTE" | "CONFIRMADA" | "CANCELADA" | "NO_SHOW" | "REALIZADA" | "EXPIRADA";
export type OrigemReserva = "MANUAL" | "IA";

// GET /reservas?quadraId=&dia= (agenda: só o que ocupa o horário, sem dados do cliente)
export type ReservaDaAgenda = {
  id: number;
  quadraId: number;
  inicio: string;
  fim: string;
  status: StatusReserva;
};

// POST /reservas e GET /reservas/minhas (esta vem com a quadra)
export type Reserva = {
  id: number;
  quadraId: number;
  inicio: string;
  fim: string;
  status: StatusReserva;
  valor: string;
  origem: OrigemReserva;
  expiraEm: string | null;
  quadra?: { id: number; nome: string };
};

export type Reembolso = { percentual: 0 | 50 | 100; valor: string };

// PATCH /reservas/:id/cancelar: a reserva + o reembolso (null se ainda não estava paga)
export type ReservaCancelada = Reserva & { reembolso: Reembolso | null };

// POST /pagamentos
export type Pagamento = {
  id: number;
  reservaId: number | null;
  periodoId?: number | null; // pagamento de plano ou mensalidade
  status: "PENDENTE" | "PAGO" | "CANCELADO" | "ESTORNADO" | "ESTORNADO_PARCIAL";
  valor: string;
};

// GET /turmas e GET /turmas/minhas (professor e quadra só com id e nome)
export type Turma = {
  id: number;
  modalidade: Modalidade;
  diaSemana: number; // 1 = segunda ... 7 = domingo
  hora: number; // relógio de Brasília
  capacidade: number;
  vigenteDesde: string; // antes disso a turma não tem aula
  quadra: { id: number; nome: string };
  professor: { id: number; nome: string };
};

// Só o que é preciso para saber quando a turma tem aula (agenda e chamada).
export type HorarioDaTurma = Pick<Turma, "diaSemana" | "hora" | "vigenteDesde"> & { quadra: { id: number } };

// GET /turmas/:id/aulas: as próximas aulas, calculadas pela API a partir da turma.
export type AulaDaTurma = {
  data: string; // AAAA-MM-DD de Brasília: identifica a aula junto com a turma
  inicio: string;
  fim: string;
  capacidade: number;
  vagasRestantes: number;
  euConfirmei: boolean;
  confirmacaoAberta: boolean; // ainda dá para confirmar/desconfirmar (até 2h antes)
};

export type StatusConfirmacao = "CONFIRMADA" | "DESCONFIRMADA" | "PRESENTE" | "FALTOU";

// POST e DELETE /turmas/:id/aulas/:data/confirmacao
export type RespostaConfirmacao = {
  confirmacao: { id: number; turmaId: number; data: string; inicio: string; status: StatusConfirmacao };
  saldo: number; // créditos que sobraram no período do plano
};

export type SituacaoNaChamada = "PRESENTE" | "FALTOU";

// GET e PATCH /turmas/:id/aulas/:data/chamada (só os confirmados; CONFIRMADA = ainda sem chamada)
export type AlunoNaChamada = {
  confirmacaoId: number;
  aluno: { id: number; nome: string };
  status: "CONFIRMADA" | SituacaoNaChamada;
  chamadaEm: string | null;
};
export type Chamada = {
  turmaId: number;
  data: string;
  inicio: string;
  fim: string;
  capacidade: number;
  alunos: AlunoNaChamada[];
};

// GET /planos (catálogo). validadeDias é null no mensal (renova todo mês).
export type TipoPlano = "PACOTE" | "MENSAL";
export type Plano = {
  id: number;
  codigo: "AVULSO" | "MENSAL_1X" | "MENSAL_2X" | "PACOTE_10";
  nome: string;
  tipo: TipoPlano;
  aulas: number; // por mês (mensal) ou no pacote inteiro
  validadeDias: number | null;
  valor: string;
};

// Um ciclo de créditos do plano: [inicio, fim). id null = mês que já começou, mas o job
// ainda não gravou (a API calcula na hora).
export type PeriodoAssinatura = {
  id: number | null;
  numero: number;
  inicio: string;
  fim: string;
  aulasIncluidas: number;
  aulasUsadas: number;
  saldo: number;
  valor: string;
  status: "PENDENTE" | "PAGO";
  venceEm: string;
};

// Situação da mensalidade (só no mensal vigente). "Inadimplente" não é status gravado:
// a API calcula na leitura.
export type Financeiro = {
  situacao: "EM_DIA" | "INADIMPLENTE";
  mesesEmAberto: number;
  valorEmAberto: string;
  vencimentoEmAberto: string | null;
};

// GET /assinaturas/minhas (a mais recente primeiro). status já é o efetivo.
export type Assinatura = {
  id: number;
  plano: Pick<Plano, "id" | "codigo" | "nome" | "tipo">;
  status: "ATIVA" | "ENCERRADA";
  valor: string;
  aulasPorPeriodo: number;
  inicio: string;
  terminaEm: string | null; // pacote: fim da validade; mensal: null enquanto renova
  canceladaEm: string | null;
  renovaAutomaticamente: boolean;
  periodoAtual: PeriodoAssinatura | null; // null se não está vigente
  financeiro: Financeiro | null;
};

// POST /assinaturas: contrata e cobra num passo só.
export type AssinaturaContratada = { assinatura: Assinatura; pagamento: Pagamento };

// POST /assinaturas/:id/pagar
export type MensalidadePaga = { pagamento: Pagamento; periodo: PeriodoAssinatura };

// POST /ia/reservas/interpretar: só uma proposta, nada é gravado
export type PropostaIa = {
  quadra: { id: number; nome: string };
  inicio: string;
  fim: string;
  disponivel: boolean;
  reserva: { quadraId: number; inicio: string; origem: "IA" } | null;
};
