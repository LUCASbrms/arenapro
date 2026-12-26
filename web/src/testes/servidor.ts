import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { Assinatura, Plano, Quadra, ResumoSemanal, Turma, Usuario } from "../api/tipos";

// API falsa dos testes (MSW). Ela intercepta o fetch de verdade do cliente HTTP, então os
// testes passam pelo mesmo caminho do app (URL, headers, tratamento de erro).
// Dados 100% fictícios. Cada teste troca as respostas que interessam com servidor.use(...).

export const API = "http://api.teste"; // o mesmo VITE_API_URL do vite.config.ts (test.env)

export const alunoFicticio: Usuario = { id: 1, nome: "Aluna Fictícia", email: "aluna@teste.dev", papel: "ALUNO" };
export const professorFicticio: Usuario = { id: 2, nome: "Professor Fictício", email: "professor@teste.dev", papel: "PROFESSOR" };
export const adminFicticio: Usuario = { id: 3, nome: "Admin Fictício", email: "admin@teste.dev", papel: "ADMIN" };

export const quadrasFicticias: Quadra[] = [
  { id: 1, nome: "Quadra 1", modalidades: ["VOLEI", "BEACH_TENNIS_KIDS"], coberta: true, ativa: true },
  { id: 2, nome: "Quadra 2", modalidades: ["BEACH_TENNIS"], coberta: true, ativa: true },
];

// Turma de vôlei às segundas, 18h, na Quadra 1, do professor fictício.
export const turmasFicticias: Turma[] = [
  {
    id: 1,
    modalidade: "VOLEI",
    diaSemana: 1,
    hora: 18,
    capacidade: 8,
    vigenteDesde: "2026-11-01T12:00:00.000Z",
    quadra: { id: 1, nome: "Quadra 1" },
    professor: { id: 2, nome: "Professor Fictício" },
  },
];

// O catálogo da migration (valores fictícios).
export const planosFicticios: Plano[] = [
  { id: 1, codigo: "AVULSO", nome: "Aula avulsa", tipo: "PACOTE", aulas: 1, validadeDias: 30, valor: "40.00" },
  { id: 2, codigo: "MENSAL_1X", nome: "Mensal 1x por semana", tipo: "MENSAL", aulas: 4, validadeDias: null, valor: "120.00" },
];

// Mensal 1x ativo, em dia, com 3 de 4 créditos no mês (21/12/2026 a 21/01/2027).
export const assinaturaFicticia: Assinatura = {
  id: 10,
  plano: { id: 2, codigo: "MENSAL_1X", nome: "Mensal 1x por semana", tipo: "MENSAL" },
  status: "ATIVA",
  valor: "120.00",
  aulasPorPeriodo: 4,
  inicio: "2026-12-21T13:00:00.000Z",
  terminaEm: null,
  canceladaEm: null,
  renovaAutomaticamente: true,
  periodoAtual: {
    id: 100,
    numero: 1,
    inicio: "2026-12-21T13:00:00.000Z",
    fim: "2027-01-21T13:00:00.000Z",
    aulasIncluidas: 4,
    aulasUsadas: 1,
    saldo: 3,
    valor: "120.00",
    status: "PAGO",
    venceEm: "2026-12-26T13:00:00.000Z",
  },
  financeiro: { situacao: "EM_DIA", mesesEmAberto: 0, valorEmAberto: "0.00", vencimentoEmAberto: null },
};

// Semana de 14 a 20/12/2026, com o texto escrito pela IA.
export const resumoFicticio: ResumoSemanal = {
  periodo: { inicio: "2026-12-14T03:00:00.000Z", fim: "2026-12-21T03:00:00.000Z" },
  numeros: {
    periodo: { inicio: "2026-12-14", fim: "2026-12-20" },
    reservas: { total: 32, porStatus: { PENDENTE: 0, CONFIRMADA: 0, CANCELADA: 1, NO_SHOW: 2, REALIZADA: 28, EXPIRADA: 1 } },
    ocupacao: { horasOcupadas: 33, horasDisponiveis: 336, percentual: 9.8, horarioFuncionamento: "07:00-23:00" },
    noShows: 2,
    receita: { reservas: "3100.00", mensalidades: "120.00", reembolsos: "50.00", liquida: "3170.00" },
    inadimplentes: { quantidade: 1, valorEmAberto: "200.00" },
  },
  texto: "Semana movimentada, com dois no-shows.",
  geradoPorIa: true,
};

// Formato de erro da API: { erro: { codigo, mensagem, detalhes? } }
export function erroDaApi(status: number, codigo: string, mensagem: string, detalhes?: { campo: string; mensagem: string }[]) {
  return HttpResponse.json({ erro: { codigo, mensagem, detalhes } }, { status });
}

// Troca quem está logado (GET /auth/me) no teste atual.
export function logadoComo(usuario: Usuario) {
  servidor.use(http.get(`${API}/auth/me`, () => HttpResponse.json(usuario)));
}

// Respostas padrão: aluno logado, sem plano, duas quadras, uma turma sem aulas, agenda e
// listas vazias.
export const handlersPadrao = [
  http.get(`${API}/auth/me`, () => HttpResponse.json(alunoFicticio)),
  http.get(`${API}/quadras`, () => HttpResponse.json(quadrasFicticias)),
  http.get(`${API}/turmas/minhas`, () => HttpResponse.json([])),
  http.get(`${API}/turmas/:id/aulas`, () => HttpResponse.json([])),
  http.get(`${API}/turmas`, () => HttpResponse.json(turmasFicticias)),
  http.get(`${API}/reservas/minhas`, () => HttpResponse.json([])),
  http.get(`${API}/reservas`, () => HttpResponse.json([])),
  http.get(`${API}/planos`, () => HttpResponse.json(planosFicticios)),
  http.get(`${API}/assinaturas/minhas`, () => HttpResponse.json([])),
  // Painel do ADMIN
  http.get(`${API}/reservas/agenda`, () => HttpResponse.json([])),
  http.get(`${API}/professores`, () => HttpResponse.json([{ id: 2, nome: "Professor Fictício" }])),
  http.get(`${API}/relatorios/resumo-semanal`, () => HttpResponse.json(resumoFicticio)),
  http.get(`${API}/relatorios/inadimplentes`, () => HttpResponse.json([])),
  http.get(`${API}/relatorios/no-shows`, () => HttpResponse.json([])),
];

export const servidor = setupServer(...handlersPadrao);
