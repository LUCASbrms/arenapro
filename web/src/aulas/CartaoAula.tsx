import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { confirmarPresenca, desconfirmarPresenca } from "../api/turmas";
import type { AulaDaTurma } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { formatarDataHora } from "../lib/fuso";
import { textoDeCreditos } from "../lib/rotulos";
import { erroDesatualizaAulas, mensagemDaConfirmacao } from "./mensagens";

// Uma aula da turma: vagas e o botão de confirmar/desconfirmar presença
// (POST/DELETE /turmas/:id/aulas/:data/confirmacao).
// O botão desabilitado com o motivo (menos de 2h, lotada) é só para o aluno não clicar à toa:
// quem decide é a API, que recusa do mesmo jeito se o front estiver desatualizado.

export function CartaoAula({ turmaId, aula }: { turmaId: number; aula: AulaDaTurma }) {
  const queryClient = useQueryClient();
  const [mensagem, setMensagem] = useState<string | null>(null);

  const atualizar = () => {
    queryClient.invalidateQueries({ queryKey: ["aulas", turmaId] });
    queryClient.invalidateQueries({ queryKey: ["assinaturas"] }); // o saldo de créditos mudou
  };

  const alterar = useMutation({
    mutationFn: () => (aula.euConfirmei ? desconfirmarPresenca(turmaId, aula.data) : confirmarPresenca(turmaId, aula.data)),
    onSuccess: ({ confirmacao, saldo }) => {
      setMensagem(
        confirmacao.status === "DESCONFIRMADA"
          ? `Presença desconfirmada. O crédito voltou: você tem ${textoDeCreditos(saldo)}.`
          : `Presença confirmada! Você ainda tem ${textoDeCreditos(saldo)} neste período.`,
      );
      atualizar();
    },
    onError: (erro) => {
      if (erroDesatualizaAulas(erro)) queryClient.invalidateQueries({ queryKey: ["aulas", turmaId] });
    },
  });

  const lotada = aula.vagasRestantes <= 0;
  // Motivo para o botão estar desabilitado (null = pode clicar).
  const motivo = !aula.confirmacaoAberta
    ? "A confirmação fecha 2h antes da aula."
    : lotada && !aula.euConfirmei
      ? "Aula lotada."
      : null;
  const erro = alterar.error ? mensagemDaConfirmacao(alterar.error) : null;
  const vagas = lotada ? "Lotada" : aula.vagasRestantes === 1 ? "1 vaga" : `${aula.vagasRestantes} vagas`;

  return (
    <div
      role="group"
      aria-label={formatarDataHora(aula.inicio)}
      className="flex flex-col gap-2 rounded-xl border border-areia-200 bg-areia-50 p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium">{formatarDataHora(aula.inicio)}</p>
          <p className="text-sm text-stone-600">
            {vagas} de {aula.capacidade}
            {aula.euConfirmei && <span className="font-medium text-mar-700"> · Você confirmou</span>}
          </p>
        </div>
        <Botao
          variante={aula.euConfirmei ? "secundario" : "primario"}
          className="shrink-0"
          onClick={() => {
            setMensagem(null);
            alterar.mutate();
          }}
          disabled={alterar.isPending || motivo !== null}
        >
          {alterar.isPending ? "Enviando…" : aula.euConfirmei ? "Desconfirmar" : "Confirmar"}
        </Botao>
      </div>

      {motivo && <p className="text-sm text-stone-600">{motivo}</p>}
      {mensagem && <Aviso tipo="sucesso">{mensagem}</Aviso>}
      {erro && (
        <Aviso tipo="erro">
          {erro.texto}
          {erro.atalhoParaPlanos && (
            <>
              {" "}
              <Link to="/plano" className="font-semibold underline">
                Ver planos
              </Link>
            </>
          )}
        </Aviso>
      )}
    </div>
  );
}
