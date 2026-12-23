import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { MENSAGEM_SESSAO_EXPIRADA, mensagemDoErro } from "../api/cliente";
import { useAuth } from "../auth/AuthContext";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Campo } from "../componentes/Campo";
import { TelaDeEntrada } from "./TelaDeEntrada";

// Tela de login (POST /auth/login). Senha errada responde 401, e aqui aparece a mensagem
// da própria API ("E-mail ou senha inválidos"): a regra de "sessão expirada" do cliente HTTP
// só vale para rotas autenticadas, e o login é pública.
export function Login() {
  const { token, entrar, sessaoExpirada } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");

  const login = useMutation({
    mutationFn: () => entrar(email, senha),
    // "/" leva para a tela inicial do papel (aluno: agenda; professor: minhas turmas).
    onSuccess: () => navigate("/", { replace: true }),
  });

  // Já logado (ex.: abriu /login de novo): vai direto para a tela inicial.
  if (token && !login.isPending) return <Navigate to="/" replace />;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    login.mutate();
  }

  return (
    <TelaDeEntrada titulo="Entrar">
      {sessaoExpirada && !login.error && <Aviso tipo="info">{MENSAGEM_SESSAO_EXPIRADA}</Aviso>}
      {login.error && <Aviso tipo="erro">{mensagemDoErro(login.error)}</Aviso>}

      <form onSubmit={enviar} className="flex flex-col gap-4">
        <Campo rotulo="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Campo
          rotulo="Senha"
          type="password"
          autoComplete="current-password"
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Botao type="submit" disabled={login.isPending}>
          {login.isPending ? "Entrando…" : "Entrar"}
        </Botao>
      </form>

      <p className="text-center text-sm text-stone-600">
        Ainda não tem conta?{" "}
        <Link to="/cadastro" className="font-semibold text-mar-700 hover:underline">
          Cadastre-se
        </Link>
      </p>
    </TelaDeEntrada>
  );
}
