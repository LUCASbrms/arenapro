import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient } from "@tanstack/react-query";
import { vi } from "vitest";
import { Provedores, RotasDoApp } from "../App";
import { salvarToken } from "../auth/armazenamento";

// Desenha o app inteiro (mesmos providers e rotas do app real) começando na rota pedida.
// O MemoryRouter guarda a URL na memória (não há barra de endereço no teste).
export function renderizarApp(rota: string, { logado = true } = {}) {
  if (logado) salvarToken("token-ficticio");

  // Sem novas tentativas nos testes: um erro aparece na hora.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const usuario = userEvent.setup();

  render(
    <Provedores queryClient={queryClient}>
      <MemoryRouter initialEntries={[rota]}>
        <RotasDoApp />
      </MemoryRouter>
    </Provedores>,
  );
  return { usuario };
}

// Congela só o relógio (Date), sem mexer em setTimeout: o MSW e o user-event continuam
// funcionando normalmente. O afterEach do setup volta o relógio real.
export function congelarRelogio(instante: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instante));
}

// Segunda-feira, 21/12/2026, 12:00 em Brasília (15:00 UTC).
export const SEGUNDA_MEIO_DIA = "2026-12-21T15:00:00.000Z";
