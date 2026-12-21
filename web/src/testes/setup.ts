import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { servidor } from "./servidor";

// Roda antes de cada arquivo de teste.
// - jest-dom: asserções de tela (toBeInTheDocument, toBeDisabled...).
// - MSW: liga a API falsa; uma requisição sem resposta definida FALHA o teste
//   (assim nenhum teste chama uma API de verdade sem perceber).
// - Depois de cada teste: desmonta a tela, volta as respostas padrão, limpa o token
//   e volta o relógio real.

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));

afterEach(() => {
  cleanup();
  servidor.resetHandlers();
  localStorage.clear();
  vi.useRealTimers();
});

afterAll(() => servidor.close());
