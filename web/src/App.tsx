import { useState, type ReactNode } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ErroApi } from "./api/cliente";
import { AuthProvider } from "./auth/AuthContext";
import { IrParaInicio, RotaProtegida, SoParaPapeis } from "./auth/RotaProtegida";
import { Layout } from "./componentes/Layout";
import { Login } from "./paginas/Login";
import { Cadastro } from "./paginas/Cadastro";
import { Agenda } from "./paginas/Agenda";
import { ReservarComIa } from "./paginas/ReservarComIa";
import { MinhasReservas } from "./paginas/MinhasReservas";
import { Aulas } from "./paginas/Aulas";
import { Plano } from "./paginas/Plano";
import { MinhasTurmas } from "./paginas/MinhasTurmas";
import { Chamada } from "./paginas/Chamada";
import { Painel } from "./paginas/Painel";
import { AgendaDoDia } from "./paginas/AgendaDoDia";
import { Quadras } from "./paginas/Quadras";
import { Turmas } from "./paginas/Turmas";
import { NaoEncontrada } from "./paginas/NaoEncontrada";

// Ponto de montagem do app: o cache de dados (TanStack Query), o login (AuthProvider)
// e as rotas. Separado em pedaços para os testes usarem os mesmos providers e rotas
// com um roteador em memória (MemoryRouter) no lugar do BrowserRouter.

export function criarQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Erro 4xx é resposta definitiva da API (repetir não muda nada); só tenta de novo
        // uma vez em erro de rede ou 5xx.
        retry: (falhas, erro) => !(erro instanceof ErroApi && erro.status >= 400 && erro.status < 500) && falhas < 1,
        refetchOnWindowFocus: true,
      },
    },
  });
}

export function Provedores({ queryClient, children }: { queryClient: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

export function RotasDoApp() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/cadastro" element={<Cadastro />} />

      {/* Telas logadas: primeiro o porteiro do login, depois a moldura com a navegação e,
          dentro dela, o porteiro do papel. Só experiência de uso: quem garante a permissão
          é a API (ver auth/papeis.ts). */}
      <Route element={<RotaProtegida />}>
        <Route path="/" element={<IrParaInicio />} />
        <Route element={<Layout />}>
          <Route element={<SoParaPapeis papeis={["ALUNO"]} />}>
            <Route path="/agenda" element={<Agenda />} />
            <Route path="/reservar-ia" element={<ReservarComIa />} />
            <Route path="/minhas-reservas" element={<MinhasReservas />} />
            <Route path="/aulas" element={<Aulas />} />
            <Route path="/plano" element={<Plano />} />
          </Route>
          <Route element={<SoParaPapeis papeis={["PROFESSOR"]} />}>
            <Route path="/minhas-turmas" element={<MinhasTurmas />} />
            <Route path="/minhas-turmas/:turmaId/:data" element={<Chamada />} />
          </Route>
          <Route element={<SoParaPapeis papeis={["ADMIN"]} />}>
            <Route path="/painel" element={<Painel />} />
            <Route path="/agenda-do-dia" element={<AgendaDoDia />} />
            <Route path="/quadras" element={<Quadras />} />
            <Route path="/turmas" element={<Turmas />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NaoEncontrada />} />
    </Routes>
  );
}

export default function App() {
  // useState garante um único QueryClient durante toda a vida do app.
  const [queryClient] = useState(criarQueryClient);
  return (
    <Provedores queryClient={queryClient}>
      <BrowserRouter>
        <RotasDoApp />
      </BrowserRouter>
    </Provedores>
  );
}
