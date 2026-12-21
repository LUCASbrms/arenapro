import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buscarEu, cadastrar as cadastrarNaApi, login } from "../api/auth";
import { definirAoExpirarSessao } from "../api/cliente";
import type { Usuario } from "../api/tipos";
import { apagarToken, lerToken, salvarToken } from "./armazenamento";

// Estado de login do app inteiro: o token, quem está logado (GET /auth/me) e as ações
// entrar, cadastrar e sair. Qualquer componente lê com useAuth().

type ValorAuth = {
  token: string | null;
  usuario: Usuario | undefined;
  carregandoUsuario: boolean;
  erroUsuario: unknown;
  // true depois que uma rota autenticada respondeu 401: a tela de login mostra o aviso.
  sessaoExpirada: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  cadastrar: (dados: { nome: string; email: string; senha: string }) => Promise<void>;
  sair: () => void;
};

const AuthContext = createContext<ValorAuth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // Lê o token salvo só na primeira renderização (quem já estava logado continua logado).
  const [token, setToken] = useState<string | null>(lerToken);
  const [sessaoExpirada, setSessaoExpirada] = useState(false);

  // O cliente HTTP avisa aqui quando uma rota autenticada respondeu 401
  // (ele mesmo já apagou o token). Limpamos o cache para não sobrar dado do usuário.
  useEffect(() => {
    definirAoExpirarSessao(() => {
      setToken(null);
      setSessaoExpirada(true);
      queryClient.clear();
    });
    return () => definirAoExpirarSessao(null);
  }, [queryClient]);

  // O token entra na chave: trocar de usuário nunca reaproveita os dados do anterior.
  const eu = useQuery({
    queryKey: ["eu", token],
    queryFn: buscarEu,
    enabled: token !== null,
    staleTime: Infinity,
  });

  async function entrar(email: string, senha: string) {
    const resposta = await login(email, senha);
    salvarToken(resposta.token);
    // O login já devolve o usuário: evita um GET /auth/me logo em seguida.
    queryClient.setQueryData(["eu", resposta.token], resposta.usuario);
    setSessaoExpirada(false);
    setToken(resposta.token);
  }

  async function cadastrar(dados: { nome: string; email: string; senha: string }) {
    await cadastrarNaApi(dados);
    await entrar(dados.email, dados.senha);
  }

  function sair() {
    apagarToken();
    setToken(null);
    setSessaoExpirada(false);
    queryClient.clear();
  }

  const valor: ValorAuth = {
    token,
    usuario: eu.data,
    carregandoUsuario: token !== null && eu.isPending,
    erroUsuario: eu.error,
    sessaoExpirada,
    entrar,
    cadastrar,
    sair,
  };

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const valor = useContext(AuthContext);
  if (!valor) throw new Error("useAuth precisa estar dentro do <AuthProvider>");
  return valor;
}
