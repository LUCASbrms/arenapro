import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { MENSAGEM_SESSAO_EXPIRADA } from "../api/cliente";
import { useAuth } from "../auth/AuthContext";
import { CONTAS_DEMO, loginDemoLigado } from "../auth/contasDemo";
import { Aviso } from "../componentes/Aviso";
import { AvisoDeEspera } from "../componentes/AvisoDeEspera";
import { Botao } from "../componentes/Botao";
import { Campo } from "../componentes/Campo";
import { erroDoEmail, separarErros, temErro, type ErrosPorCampo } from "../lib/validacao";
import { TelaDeEntrada } from "./TelaDeEntrada";

// Tela de login (POST /auth/login). Senha errada responde 401, e aqui aparece a mensagem
// da própria API ("E-mail ou senha inválidos"): a regra de "sessão expirada" do cliente HTTP
// só vale para rotas autenticadas, e o login é pública.
// noValidate desliga o balão do navegador: ele aceitaria "semplano@com" e, para os outros
// erros, mostraria a mensagem em outro lugar. A nossa validação põe tudo embaixo do campo.
//
// Demonstração pública (VITE_LOGIN_DEMO=true): no lugar do formulário e do link de cadastro,
// só os botões das contas fictícias. O caminho é o mesmo POST /auth/login.
export function Login() {
  const { token, entrar, sessaoExpirada } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [errosLocais, setErrosLocais] = useState<ErrosPorCampo>({});

  const login = useMutation({
    mutationFn: (conta: { email: string; senha: string }) => entrar(conta.email, conta.senha),
    // "/" leva para a tela inicial do papel (aluno: agenda; professor: minhas turmas).
    onSuccess: () => navigate("/", { replace: true }),
  });

  // Já logado (ex.: abriu /login de novo): vai direto para a tela inicial.
  if (token && !login.isPending) return <Navigate to="/" replace />;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const erros = { email: erroDoEmail(email), senha: senha ? undefined : "Informe a senha." };
    setErrosLocais(erros);
    if (temErro(erros)) login.reset(); // tira da tela o erro da tentativa anterior
    else login.mutate({ email, senha });
  }

  const { porCampo, geral } = separarErros(login.error, ["email", "senha"]);
  const erros = temErro(errosLocais) ? errosLocais : porCampo;

  const avisos = (
    <>
      {sessaoExpirada && !login.error && <Aviso tipo="info">{MENSAGEM_SESSAO_EXPIRADA}</Aviso>}
      {geral && <Aviso tipo="erro">{geral}</Aviso>}
      {login.isPending && <AvisoDeEspera />}
    </>
  );

  if (loginDemoLigado()) {
    return (
      <TelaDeEntrada titulo="Entrar">
        <Aviso tipo="info">
          Demonstração com dados fictícios, que qualquer visitante pode alterar. Não digite dados pessoais.
        </Aviso>
        {avisos}
        <div className="flex flex-col gap-3">
          {CONTAS_DEMO.map((conta) => (
            <Botao key={conta.email} onClick={() => login.mutate(conta)} disabled={login.isPending}>
              {login.isPending && login.variables.email === conta.email ? "Entrando…" : conta.rotulo}
            </Botao>
          ))}
        </div>
      </TelaDeEntrada>
    );
  }

  return (
    <TelaDeEntrada titulo="Entrar">
      {avisos}

      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <Campo
          rotulo="E-mail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={erros.email}
        />
        <Campo
          rotulo="Senha"
          type="password"
          autoComplete="current-password"
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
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
