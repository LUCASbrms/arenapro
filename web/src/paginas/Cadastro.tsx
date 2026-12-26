import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Campo } from "../componentes/Campo";
import { erroDaSenhaNova, erroDoEmail, erroDoNome, separarErros, temErro, type ErrosPorCampo } from "../lib/validacao";
import { TelaDeEntrada } from "./TelaDeEntrada";

// Cadastro de aluno (POST /auth/cadastro) seguido de login automático.
// As regras (nome com 2+ letras, e-mail completo, senha com 8+ caracteres) são checadas também
// no navegador (lib/validacao.ts), só para avisar mais cedo: quem decide é a API. Se ela responder
// 400 com detalhes, cada mensagem aparece embaixo do seu campo; 409 (e-mail já existe) vai no aviso.
// Na demonstração pública o login esconde o link para cá, mas a rota existe: se alguém abrir pelo
// endereço, a API responde 403 CADASTRO_DESATIVADO_NA_DEMO e a mensagem dela aparece no aviso.
export function Cadastro() {
  const { token, cadastrar } = useAuth();
  const navigate = useNavigate();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [errosLocais, setErrosLocais] = useState<ErrosPorCampo>({});

  const cadastro = useMutation({
    mutationFn: () => cadastrar({ nome, email, senha }),
    onSuccess: () => navigate("/", { replace: true }),
  });

  if (token && !cadastro.isPending) return <Navigate to="/" replace />;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const erros = { nome: erroDoNome(nome), email: erroDoEmail(email), senha: erroDaSenhaNova(senha) };
    setErrosLocais(erros);
    if (temErro(erros)) cadastro.reset(); // tira da tela o erro da tentativa anterior
    else cadastro.mutate();
  }

  const { porCampo, geral } = separarErros(cadastro.error, ["nome", "email", "senha"]);
  const erros = temErro(errosLocais) ? errosLocais : porCampo;

  return (
    <TelaDeEntrada titulo="Criar conta de aluno">
      {geral && <Aviso tipo="erro">{geral}</Aviso>}

      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <Campo
          rotulo="Nome"
          autoComplete="name"
          required
          maxLength={100}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          erro={erros.nome}
        />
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
          rotulo="Senha (mínimo 8 caracteres)"
          type="password"
          autoComplete="new-password"
          required
          maxLength={72}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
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
