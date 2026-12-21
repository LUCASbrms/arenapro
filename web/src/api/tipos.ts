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
  status: "PENDENTE" | "PAGO" | "CANCELADO" | "ESTORNADO" | "ESTORNADO_PARCIAL";
  valor: string;
};

// GET /turmas (só o que a agenda precisa: a aula da turma ocupa a quadra, RN09)
export type Turma = {
  id: number;
  modalidade: Modalidade;
  diaSemana: number; // 1 = segunda ... 7 = domingo
  hora: number; // relógio de Brasília
  vigenteDesde: string;
  quadra: { id: number; nome: string };
};

// POST /ia/reservas/interpretar: só uma proposta, nada é gravado
export type PropostaIa = {
  quadra: { id: number; nome: string };
  inicio: string;
  fim: string;
  disponivel: boolean;
  reserva: { quadraId: number; inicio: string; origem: "IA" } | null;
};
