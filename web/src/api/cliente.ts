import { apagarToken, lerToken } from "../auth/armazenamento";

// Cliente HTTP único do front: TODA chamada à API passa por aqui. Ele:
// 1) monta a URL a partir de VITE_API_URL;
// 2) envia o token no header Authorization (rotas autenticadas);
// 3) transforma o formato de erro da API { erro: { codigo, mensagem, detalhes? } } em ErroApi,
//    para as telas mostrarem erro.mensagem sem saber nada de HTTP;
// 4) trata a sessão expirada (401 numa rota autenticada) num lugar só.

const URL_DA_API = (import.meta.env.VITE_API_URL ?? "http://localhost:3333").replace(/\/+$/, "");

export const MENSAGEM_SESSAO_EXPIRADA = "Sua sessão expirou. Entre de novo para continuar.";
const MENSAGEM_SEM_CONEXAO = "Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.";

export type DetalheErro = { campo: string; mensagem: string };

// Erro que as telas recebem. status 0 = nem chegou resposta (rede caiu, API fora do ar).
export class ErroApi extends Error {
  readonly status: number;
  readonly codigo: string;
  readonly detalhes: DetalheErro[];

  constructor(status: number, codigo: string, mensagem: string, detalhes: DetalheErro[] = []) {
    super(mensagem);
    this.name = "ErroApi";
    this.status = status;
    this.codigo = codigo;
    this.detalhes = detalhes;
  }

  // Mesmo texto de erro.mensagem da API (o Error guarda em "message").
  get mensagem() {
    return this.message;
  }
}

// Quem quer saber que a sessão expirou (o AuthContext) se registra aqui.
// Fica fora do React para o cliente não depender de componentes.
let aoExpirarSessao: (() => void) | null = null;
export function definirAoExpirarSessao(funcao: (() => void) | null) {
  aoExpirarSessao = funcao;
}

type Opcoes = {
  metodo?: "GET" | "POST" | "PATCH" | "DELETE";
  corpo?: unknown;
  // false nas rotas públicas (login, cadastro): não envia token e um 401 ali é só
  // "senha errada", nunca "sessão expirada".
  autenticada?: boolean;
};

export async function requisicao<T>(caminho: string, { metodo = "GET", corpo, autenticada = true }: Opcoes = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (corpo !== undefined) headers["Content-Type"] = "application/json";

  const token = autenticada ? lerToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let resposta: Response;
  try {
    resposta = await fetch(`${URL_DA_API}${caminho}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi(0, "SEM_CONEXAO", MENSAGEM_SEM_CONEXAO);
  }

  // Sessão expirada (ou token inválido) SÓ quando mandamos um token: apaga o token e avisa.
  if (resposta.status === 401 && token) {
    apagarToken();
    aoExpirarSessao?.();
    throw new ErroApi(401, "SESSAO_EXPIRADA", MENSAGEM_SESSAO_EXPIRADA);
  }

  const corpoDaResposta = await lerJson(resposta);

  if (!resposta.ok) {
    const erro = (corpoDaResposta as { erro?: { codigo?: string; mensagem?: string; detalhes?: DetalheErro[] } } | null)?.erro;
    throw new ErroApi(
      resposta.status,
      erro?.codigo ?? "ERRO_DESCONHECIDO",
      erro?.mensagem ?? `Algo deu errado (erro ${resposta.status}). Tente de novo.`,
      erro?.detalhes ?? [],
    );
  }

  return corpoDaResposta as T;
}

// Resposta vazia (204) ou que não é JSON vira null, em vez de quebrar.
async function lerJson(resposta: Response): Promise<unknown> {
  const texto = await resposta.text();
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

// Mensagem para mostrar na tela a partir de qualquer erro (inclusive os que não são ErroApi).
// Erro de validação (400) traz os detalhes por campo: eles dizem o que corrigir, e a mensagem
// geral ("Dados inválidos") não.
export function mensagemDoErro(erro: unknown): string {
  if (!(erro instanceof ErroApi)) return "Algo deu errado. Tente de novo.";
  if (erro.detalhes.length > 0) return erro.detalhes.map((d) => comMaiuscula(d.mensagem)).join(". ");
  return erro.mensagem;
}

// As mensagens de validação da API começam em minúscula ("email inválido").
export function comMaiuscula(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
