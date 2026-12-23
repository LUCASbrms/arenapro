import type { ReactNode } from "react";
import { Navigate, Outlet } from "react-router";
import { mensagemDoErro } from "../api/cliente";
import type { Papel } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { useAuth } from "./AuthContext";
import { INICIO_DO_PAPEL } from "./papeis";

// Porteiros das telas logadas.
// Importante: isto é só experiência de uso. Quem protege os dados de verdade é a API
// (autenticar + autorizar em cada rota); esconder uma tela não protege nada (ver papeis.ts).

// 1º porteiro: exige login e espera saber quem é o usuário (GET /auth/me).
// Quem não está logado (ou teve a sessão expirada) vai para /login.
// ADMIN ainda não tem telas: vê o aviso "em breve" (o painel do dono é a parte 3).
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

  if (usuario.papel === "ADMIN") {
    return (
      <TelaCentral>
        <h1 className="text-xl font-semibold">Olá, {usuario.nome}</h1>
        <Aviso tipo="info">O painel do administrador vem em breve. Por enquanto, o app atende alunos e professores.</Aviso>
        <Botao variante="secundario" onClick={sair}>
          Sair
        </Botao>
      </TelaCentral>
    );
  }

  return <Outlet />;
}

// 2º porteiro (dentro do 1º): só deixa passar os papéis da lista. Os outros vão para a
// tela inicial do próprio papel (ex.: professor que digita /agenda vai para /minhas-turmas).
export function SoParaPapeis({ papeis }: { papeis: Papel[] }) {
  const { usuario } = useAuth();
  if (!usuario) return null; // não acontece: o 1º porteiro já esperou o usuário
  if (!papeis.includes(usuario.papel)) return <Navigate to={INICIO_DO_PAPEL[usuario.papel]} replace />;
  return <Outlet />;
}

// "/" -> tela inicial do papel de quem está logado.
export function IrParaInicio() {
  const { usuario } = useAuth();
  return usuario ? <Navigate to={INICIO_DO_PAPEL[usuario.papel]} replace /> : null;
}

function TelaCentral({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">{children}</main>;
}
