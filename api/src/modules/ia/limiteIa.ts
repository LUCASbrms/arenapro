import { diaEmSaoPaulo } from "../../lib/fuso";
import { ErroIa } from "./cliente/ClienteIa";

// Limite de uso da IA, em memória. Cada chamada à IA é paga, e na demonstração pública qualquer
// visitante pode disparar uma. Dois limites, conferidos logo antes de chamar a IA:
// - por usuário, nos últimos 60 minutos (janela deslizante): segura quem insiste;
// - total por dia de Brasília, somando todos os usuários: é o que protege o custo.
//
// Passou do limite: lança ErroIa("LIMITE"), que os services já tratam como qualquer falha da IA
// (interpretação -> 503 e formulário manual; resumo -> texto automático). Nada novo no front.
//
// Conta a TENTATIVA, mesmo que a IA falhe depois (um timeout também pode ser cobrado). Um pedido
// recusado pelo limite não conta.
//
// Limites aceitos (ver docs/requisitos.md): some quando a API reinicia ou "dorme", e vale por
// instância. A proteção definitiva é o limite de gasto configurado no painel da Anthropic.

export const LIMITE_USUARIO_HORA_PADRAO = 10;
export const LIMITE_TOTAL_DIA_PADRAO = 30;
const UMA_HORA_EM_MS = 60 * 60 * 1000;

type Ambiente = Partial<Record<"IA_LIMITE_USUARIO_HORA" | "IA_LIMITE_TOTAL_DIA", string>>;

// Só aceita inteiro de 0 para cima (0 = nenhuma chamada). Vazio ou inválido ("dez", "-1") usa o
// padrão: um erro de digitação nunca deixa a IA sem limite.
export function lerLimite(valor: string | undefined, padrao: number) {
  const texto = valor?.trim() ?? "";
  return /^\d+$/.test(texto) ? Number(texto) : padrao;
}

const usosPorUsuario = new Map<number, number[]>(); // id do usuário -> instantes (ms) da última hora
let diaAtual = "";
let usosNoDia = 0;

// Confere e já registra o uso. Não há await no meio, então duas requisições simultâneas não
// conseguem gastar a mesma vaga (o Node executa uma de cada vez).
// O ambiente é lido a cada chamada, o que permite testar valores diferentes.
export function consumirLimiteDaIa(usuarioId: number, agora = new Date(), ambiente: Ambiente = process.env) {
  const instante = agora.getTime();
  const dia = diaEmSaoPaulo(agora);
  if (dia !== diaAtual) {
    diaAtual = dia;
    usosNoDia = 0;
  }

  // Descarta o que já saiu da janela de 1 hora (de todos, para a memória não crescer).
  for (const [id, instantes] of usosPorUsuario) {
    const recentes = instantes.filter((i) => instante - i < UMA_HORA_EM_MS);
    if (recentes.length > 0) usosPorUsuario.set(id, recentes);
    else usosPorUsuario.delete(id);
  }

  if (usosNoDia >= lerLimite(ambiente.IA_LIMITE_TOTAL_DIA, LIMITE_TOTAL_DIA_PADRAO)) {
    throw new ErroIa("LIMITE", "Limite diário de uso da IA atingido");
  }
  const doUsuario = usosPorUsuario.get(usuarioId) ?? [];
  if (doUsuario.length >= lerLimite(ambiente.IA_LIMITE_USUARIO_HORA, LIMITE_USUARIO_HORA_PADRAO)) {
    throw new ErroIa("LIMITE", "Limite de uso da IA por usuário atingido");
  }

  usosNoDia += 1;
  usosPorUsuario.set(usuarioId, [...doUsuario, instante]);
}

// Usado nos testes, para cada um começar com os contadores zerados.
export function limparLimitesDaIa() {
  usosPorUsuario.clear();
  diaAtual = "";
  usosNoDia = 0;
}
