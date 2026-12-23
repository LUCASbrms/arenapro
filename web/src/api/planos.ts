import { requisicao } from "./cliente";
import type { Assinatura, AssinaturaContratada, MensalidadePaga, Plano } from "./tipos";

// Catálogo de planos e assinaturas do aluno. Todo pagamento é SIMULADO: a API usa um
// gateway fictício que sempre aprova (projeto de portfólio, nenhum valor é cobrado).

export function listarPlanos() {
  return requisicao<Plano[]>("/planos");
}

export function listarMinhasAssinaturas() {
  return requisicao<Assinatura[]>("/assinaturas/minhas");
}

// Contrata e cobra num passo só: recusado (402) não grava nada.
export function contratarPlano(planoId: number) {
  return requisicao<AssinaturaContratada>("/assinaturas", { metodo: "POST", corpo: { planoId } });
}

// Paga o mês em aberto mais antigo do plano mensal.
export function pagarMensalidade(assinaturaId: number) {
  return requisicao<MensalidadePaga>(`/assinaturas/${assinaturaId}/pagar`, { metodo: "POST" });
}

// Só o mensal em dia: vale até o fim do mês atual, sem reembolso.
export function cancelarPlano(assinaturaId: number) {
  return requisicao<Assinatura>(`/assinaturas/${assinaturaId}/cancelar`, { metodo: "PATCH" });
}
