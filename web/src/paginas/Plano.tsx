import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { listarMinhasAssinaturas } from "../api/planos";
import { Aviso } from "../componentes/Aviso";
import { CatalogoDePlanos } from "../plano/CatalogoDePlanos";
import { MeuPlano } from "../plano/MeuPlano";

// Tela do plano do aluno (GET /assinaturas/minhas).
// Com plano vigente: "Meu plano" (créditos, validade, mensalidade, pagar e cancelar).
// Sem plano vigente: o catálogo para contratar. O catálogo some quando há plano ativo
// porque a API recusaria uma segunda contratação (409 PLANO_JA_ATIVO).
export function Plano() {
  const assinaturas = useQuery({ queryKey: ["assinaturas"], queryFn: listarMinhasAssinaturas });
  // Mensagem de sucesso da última ação (contratar, pagar, cancelar). Fica na página porque
  // a contratação troca o catálogo pelo "Meu plano" e a mensagem precisa sobreviver à troca.
  const [mensagem, setMensagem] = useState<string | null>(null);

  if (assinaturas.isPending) return <p className="text-stone-600">Carregando seu plano…</p>;
  if (assinaturas.error) return <Aviso tipo="erro">{mensagemDoErro(assinaturas.error)}</Aviso>;

  // O status já vem efetivo da API (vencida = ENCERRADA, mesmo antes do job gravar).
  const vigente = assinaturas.data.find((a) => a.status === "ATIVA");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{vigente ? "Meu plano" : "Planos de aula"}</h1>
        <p className="text-sm text-stone-600">Com um plano, você confirma presença nas aulas das turmas. Cada aula usa 1 crédito.</p>
      </div>

      {mensagem && <Aviso tipo="sucesso">{mensagem}</Aviso>}

      {vigente ? <MeuPlano assinatura={vigente} aoConcluir={setMensagem} /> : <CatalogoDePlanos aoContratar={setMensagem} />}
    </div>
  );
}
