import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { ErroApi, mensagemDoErro } from "../api/cliente";
import { useAuth } from "../auth/AuthContext";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Campo } from "../componentes/Campo";
import { TelaDeEntrada } from "./TelaDeEntrada";

// Cadastro de aluno (POST /auth/cadastro) seguido de login automático.
// As regras (nome com 2+ letras, senha com 8+ caracteres) são checadas também no navegador
// (minLength), só para avisar mais cedo: quem decide é a API, que pode responder 400 com
// a lista de campos inválidos (detalhes) ou 409 se o e-mail já existe.
export function Cadastro() {
  const { token, cadastrar } = useAuth();
  const navigate = useNavigate();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");

  const cadastro = useMutation({
    mutationFn: () => cadastrar({ nome, email, senha }),
    onSuccess: () => navigate("/agenda", { replace: true }),
  });

  if (token && !cadastro.isPending) return <Navigate to="/agenda" replace />;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    cadastro.mutate();
  }

  const detalhes = cadastro.error instanceof ErroApi ? cadastro.error.detalhes : [];

  return (
    <TelaDeEntrada titulo="Criar conta de aluno">
      {cadastro.error && (
        <Aviso tipo="erro">
          {mensagemDoErro(cadastro.error)}
          {detalhes.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {detalhes.map((d) => (
                <li key={d.campo}>{d.mensagem}</li>
              ))}
            </ul>
          )}
        </Aviso>
      )}

      <form onSubmit={enviar} className="flex flex-col gap-4">
        <Campo rotulo="Nome" autoComplete="name" required minLength={2} maxLength={100} value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo rotulo="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Campo
          rotulo="Senha (mínimo 8 caracteres)"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Botao type="submit" disabled={cadastro.isPending}>
          {cadastro.isPending ? "Criando conta…" : "Criar conta"}
        </Botao>
      </form>

      <p className="text-center text-sm text-stone-600">
        Já tem conta?{" "}
        <Link to="/login" className="font-semibold text-mar-700 hover:underline">
          Entrar
        </Link>
      </p>
    </TelaDeEntrada>
  );
}
