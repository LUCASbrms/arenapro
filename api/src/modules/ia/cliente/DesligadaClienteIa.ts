import { ErroIa, type ClienteIa } from "./ClienteIa";

// Usada quando não há ANTHROPIC_API_KEY: a IA fica desligada e a API continua funcionando.
// Toda chamada falha com o motivo DESLIGADA:
// - interpretação de reserva -> 503 IA_INDISPONIVEL (o aluno usa o formulário normal);
// - resumo semanal -> números + texto de template (geradoPorIa: false).
export class DesligadaClienteIa implements ClienteIa {
  async interpretarPedidoDeReserva(): Promise<unknown> {
    throw new ErroIa("DESLIGADA", "IA desligada: ANTHROPIC_API_KEY não configurada");
  }

  async escreverResumoSemanal(): Promise<unknown> {
    throw new ErroIa("DESLIGADA", "IA desligada: ANTHROPIC_API_KEY não configurada");
  }
}
