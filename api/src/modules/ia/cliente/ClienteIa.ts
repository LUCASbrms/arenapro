import type { Modalidade } from "../../../generated/prisma/client";

// Contrato que qualquer "cliente de IA" precisa cumprir (mesmo padrão do GatewayPagamento).
// Os services só conhecem esta interface: trocar a Anthropic por outro provedor, desligar a
// IA ou simular nos testes não muda nenhuma regra de negócio.
//
// Os métodos devolvem `unknown` de propósito: o que vem da IA é dado NÃO confiável.
// Quem chama sempre valida com Zod antes de usar (ver ia.schemas.ts).

// O que a IA precisa saber para entender "amanhã às 19h na quadra de vôlei".
// Tudo calculado pelo nosso código (fuso.ts), nunca pela IA.
export type ContextoPedidoReserva = {
  texto: string; // o pedido do aluno, como ele digitou (até 300 caracteres)
  agora: { data: string; hora: string; diaDaSemana: string }; // relógio de Brasília
  calendario: { data: string; diaDaSemana: string }[]; // hoje + próximos 13 dias
  quadras: { id: number; nome: string; modalidades: Modalidade[] }[]; // só as ativas
};

// Só números agregados da semana: nenhum nome, e-mail ou id de aluno.
export type NumerosResumoSemanal = {
  periodo: { inicio: string; fim: string }; // AAAA-MM-DD (segunda e domingo, em Brasília)
  reservas: { total: number; porStatus: Record<string, number> };
  ocupacao: { horasOcupadas: number; horasDisponiveis: number; percentual: number; horarioFuncionamento: string };
  noShows: number;
  receita: { reservas: string; mensalidades: string; reembolsos: string; liquida: string }; // em reais ("123.45")
  inadimplentes: { quantidade: number; valorEmAberto: string };
};

// Por que a IA não respondeu algo utilizável. Os services transformam qualquer um destes
// em 503 IA_INDISPONIVEL (interpretação) ou em texto de template (resumo).
export type MotivoFalhaIa =
  | "DESLIGADA" // sem ANTHROPIC_API_KEY
  | "LIMITE" // passou do limite por usuário/hora ou do total do dia (limiteIa.ts)
  | "TIMEOUT" // passou de 10s
  | "RECUSA" // stop_reason "refusal"
  | "MAX_TOKENS" // stop_reason "max_tokens": a resposta veio cortada
  | "RESPOSTA_INVALIDA" // não é JSON ou não passou no Zod
  | "API"; // qualquer outro erro do provedor (rede, 401, 429, 500...)

export class ErroIa extends Error {
  constructor(
    public readonly motivo: MotivoFalhaIa,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ErroIa";
  }
}

export interface ClienteIa {
  // Extrai dados estruturados do pedido. NÃO decide disponibilidade nem cria reserva.
  interpretarPedidoDeReserva(contexto: ContextoPedidoReserva): Promise<unknown>;
  // Escreve um texto curto em português a partir dos números já calculados.
  escreverResumoSemanal(numeros: NumerosResumoSemanal): Promise<unknown>;
}

// Log de falha sem o texto do aluno nem a resposta da IA (só a operação e o motivo).
export function registrarFalhaIa(operacao: string, erro: unknown) {
  const motivo = erro instanceof ErroIa ? erro.motivo : "INESPERADO";
  console.warn(`[ia] ${operacao} falhou: ${motivo}`);
}
