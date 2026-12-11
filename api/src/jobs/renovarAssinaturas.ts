import { renovarAssinaturas } from "../modules/assinaturas/assinaturas.service";
import { iniciarJobPeriodico } from "./jobPeriodico";

// Job periódico das assinaturas de planos de aula:
// - encerra as assinaturas cuja validade acabou (ATIVA com terminaEm no passado -> ENCERRADA);
// - cria o mês novo (PENDENTE) dos mensais que renovam.
//
// Também é faxina, não garantia: a API trata uma assinatura vencida como encerrada na hora,
// o pagamento e o cancelamento criam os meses que faltam, e a inadimplência é calculada
// a partir das datas, sem depender das linhas que o job cria.
// Idempotente: rodar duas vezes (ou em duas instâncias da API) não duplica nenhum mês.
export function iniciarJobDeAssinaturas(intervaloMs = 60_000) {
  return iniciarJobPeriodico("assinaturas", () => renovarAssinaturas(), intervaloMs);
}
