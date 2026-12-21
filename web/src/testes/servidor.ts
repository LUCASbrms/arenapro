import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { Quadra, Turma, Usuario } from "../api/tipos";

// API falsa dos testes (MSW). Ela intercepta o fetch de verdade do cliente HTTP, então os
// testes passam pelo mesmo caminho do app (URL, headers, tratamento de erro).
// Dados 100% fictícios. Cada teste troca as respostas que interessam com servidor.use(...).

export const API = "http://api.teste"; // o mesmo VITE_API_URL do vite.config.ts (test.env)

export const alunoFicticio: Usuario = { id: 1, nome: "Aluna Fictícia", email: "aluna@teste.dev", papel: "ALUNO" };

export const quadrasFicticias: Quadra[] = [
  { id: 1, nome: "Quadra 1", modalidades: ["VOLEI", "BEACH_TENNIS_KIDS"], coberta: true, ativa: true },
  { id: 2, nome: "Quadra 2", modalidades: ["BEACH_TENNIS"], coberta: true, ativa: true },
];

// Turma de vôlei às segundas, 18h, na Quadra 1.
export const turmasFicticias: Turma[] = [
  {
    id: 1,
    modalidade: "VOLEI",
    diaSemana: 1,
    hora: 18,
    vigenteDesde: "2026-11-01T12:00:00.000Z",
    quadra: { id: 1, nome: "Quadra 1" },
  },
];

// Formato de erro da API: { erro: { codigo, mensagem } }
export function erroDaApi(status: number, codigo: string, mensagem: string) {
  return HttpResponse.json({ erro: { codigo, mensagem } }, { status });
}

// Respostas padrão: aluno logado, duas quadras, uma turma, agenda e lista de reservas vazias.
export const handlersPadrao = [
  http.get(`${API}/auth/me`, () => HttpResponse.json(alunoFicticio)),
  http.get(`${API}/quadras`, () => HttpResponse.json(quadrasFicticias)),
  http.get(`${API}/turmas`, () => HttpResponse.json(turmasFicticias)),
  http.get(`${API}/reservas/minhas`, () => HttpResponse.json([])),
  http.get(`${API}/reservas`, () => HttpResponse.json([])),
];

export const servidor = setupServer(...handlersPadrao);
