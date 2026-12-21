import type { ReactNode } from "react";
import { Navigate, Outlet } from "react-router";
import { mensagemDoErro } from "../api/cliente";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { useAuth } from "./AuthContext";

// Porteiro das telas que exigem login. Quem não está logado (ou teve a sessão expirada)
// vai para /login. Nesta parte do projeto, só ALUNO usa o front.
// Importante: isto é só experiência de uso. Quem protege os dados de verdade é a API
// (autenticar + autorizar em cada rota); esconder uma tela não protege nada.
export function RotaProtegida() {
  const { token, usuario, carregandoUsuario, erroUsuario, sair } = useAuth();

  if (!token) return <Navigate to="/login" replace />;

  if (carregandoUsuario) {
    return <p className="p-6 text-center text-stone-600">Carregando…</p>;
  }

  if (!usuario) {
    // Ex.: API fora do ar. (O 401 não chega aqui: ele apaga o token e cai no Navigate acima.)
    return (
      <TelaCentral>
        <Aviso tipo="erro">{mensagemDoErro(erroUsuario)}</Aviso>
        <Botao variante="secundario" onClick={sair}>
          Sair
        </Botao>
      </TelaCentral>
    );
  }

  if (usuario.papel !== "ALUNO") {
    return (
      <TelaCentral>
        <h1 className="text-xl font-semibold">Olá, {usuario.nome}</h1>
        <Aviso tipo="info">Por enquanto, o app está disponível só para alunos. A área da equipe vem em breve.</Aviso>
        <Botao variante="secundario" onClick={sair}>
          Sair
        </Botao>
      </TelaCentral>
    );
  }

  return <Outlet />;
}

function TelaCentral({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">{children}</main>;
}
