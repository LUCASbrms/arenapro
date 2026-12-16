import Anthropic, { APIConnectionTimeoutError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ErroIa, type ClienteIa, type ContextoPedidoReserva, type NumerosResumoSemanal } from "./ClienteIa";
import { pedidoInterpretadoSchema, resumoGeradoSchema } from "../ia.schemas";
import { mensagemDoPedido, mensagemDoResumo, SYSTEM_INTERPRETAR_RESERVA, SYSTEM_RESUMO_SEMANAL } from "../prompts";

// Implementação real, com o SDK oficial da Anthropic (@anthropic-ai/sdk).
//
// - Structured outputs: output_config.format recebe o JSON Schema gerado do nosso Zod
//   (zodOutputFormat). A API só gera texto que segue esse schema.
// - Usamos messages.create (e não messages.parse) para olhar o stop_reason ANTES de ler o
//   conteúdo: numa recusa ou num corte por max_tokens o JSON vem incompleto e o parse
//   esconderia o motivo. O JSON é lido aqui e validado com Zod de novo no service.
// - effort "low": extração e texto curto são tarefas simples (e mais rápidas).
// - Sem ferramentas (tools): a IA não consegue agir, só responder.
// - Timeout de 10s e sem retentativas: configurados no cliente do SDK (ver index.ts).
// - Sem fallback para outro modelo: recusa vira 503 direto (decisão em docs/requisitos.md).

// Teto de tokens da resposta. O raciocínio do modelo também conta nesse limite.
export const MAX_TOKENS_IA = 4096;

// Só a parte do SDK que usamos. Recebida pelo construtor para os testes trocarem por um
// SDK falso (sem rede) e conferirem o tratamento de cada stop_reason.
export type SdkAnthropic = { messages: Pick<Anthropic["messages"], "create"> };

const formatoPedido = zodOutputFormat(pedidoInterpretadoSchema);
const formatoResumo = zodOutputFormat(resumoGeradoSchema);

export class AnthropicClienteIa implements ClienteIa {
  constructor(
    private readonly sdk: SdkAnthropic,
    private readonly modelo: string,
  ) {}

  interpretarPedidoDeReserva(contexto: ContextoPedidoReserva): Promise<unknown> {
    return this.gerarJson(SYSTEM_INTERPRETAR_RESERVA, mensagemDoPedido(contexto), formatoPedido);
  }

  escreverResumoSemanal(numeros: NumerosResumoSemanal): Promise<unknown> {
    return this.gerarJson(SYSTEM_RESUMO_SEMANAL, mensagemDoResumo(numeros), formatoResumo);
  }

  private async gerarJson(
    system: string,
    conteudo: string,
    formato: typeof formatoPedido | typeof formatoResumo,
  ): Promise<unknown> {
    let resposta: Anthropic.Message;
    try {
      resposta = await this.sdk.messages.create({
        model: this.modelo,
        max_tokens: MAX_TOKENS_IA,
        system,
        messages: [{ role: "user", content: conteudo }],
        output_config: { effort: "low", format: formato },
      });
    } catch (erro) {
      // Classes de erro do SDK (nunca comparar a mensagem de texto).
      if (erro instanceof APIConnectionTimeoutError) {
        throw new ErroIa("TIMEOUT", "A IA não respondeu dentro do tempo limite");
      }
      const status = erro instanceof Anthropic.APIError ? erro.status : undefined;
      throw new ErroIa("API", `Erro ao chamar a IA${status ? ` (HTTP ${status})` : ""}`);
    }

    // stop_reason primeiro: com recusa ou corte, o conteúdo não é confiável.
    if (resposta.stop_reason === "refusal") {
      throw new ErroIa("RECUSA", "A IA recusou o pedido");
    }
    if (resposta.stop_reason === "max_tokens") {
      throw new ErroIa("MAX_TOKENS", "A resposta da IA foi cortada (max_tokens)");
    }
    if (resposta.stop_reason !== "end_turn") {
      throw new ErroIa("RESPOSTA_INVALIDA", `stop_reason inesperado: ${resposta.stop_reason}`);
    }

    // A resposta pode ter blocos de raciocínio (thinking); o JSON está nos blocos de texto.
    const texto = resposta.content
      .filter((bloco) => bloco.type === "text")
      .map((bloco) => bloco.text)
      .join("");
    try {
      return JSON.parse(texto);
    } catch {
      throw new ErroIa("RESPOSTA_INVALIDA", "A IA não devolveu um JSON válido");
    }
  }
}
