import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { pagarReserva } from "../api/pagamentos";
import { cancelarReserva, listarMinhasReservas } from "../api/reservas";
import type { Reembolso, Reserva, StatusReserva } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { formatarDataHora, formatarHora, formatarReais } from "../lib/fuso";

// Minhas reservas (GET /reservas/minhas): próximas em cima, histórico embaixo.
// Ações: pagar (POST /pagamentos) e cancelar (PATCH /reservas/:id/cancelar), mostrando
// o reembolso que a API calculou. O front não calcula reembolso: só mostra o que veio.

const ROTULO_STATUS: Record<StatusReserva, string> = {
  PENDENTE: "Aguardando pagamento",
  CONFIRMADA: "Confirmada",
  CANCELADA: "Cancelada",
  NO_SHOW: "Não compareceu",
  REALIZADA: "Realizada",
  EXPIRADA: "Expirada",
};

const ESTILO_STATUS: Record<StatusReserva, string> = {
  PENDENTE: "bg-areia-200 text-stone-800",
  CONFIRMADA: "bg-mar-100 text-mar-800",
  CANCELADA: "bg-stone-100 text-stone-500",
  NO_SHOW: "bg-red-50 text-red-700",
  REALIZADA: "bg-stone-100 text-stone-600",
  EXPIRADA: "bg-stone-100 text-stone-500",
};

// Mesma regra da API: PENDENTE com o prazo vencido já é EXPIRADA, mesmo que o job
// ainda não tenha gravado isso.
export function statusEfetivo(reserva: Reserva, agora: Date): StatusReserva {
  if (reserva.status === "PENDENTE" && reserva.expiraEm && new Date(reserva.expiraEm) <= agora) return "EXPIRADA";
  return reserva.status;
}

export function mensagemDoReembolso(reembolso: Reembolso | null) {
  if (!reembolso) return "Reserva cancelada.";
  if (reembolso.percentual === 0) return "Reserva cancelada sem reembolso (faltavam menos de 2 horas para o jogo).";
  return `Reserva cancelada. Reembolso de ${formatarReais(reembolso.valor)} (${reembolso.percentual}% do valor pago).`;
}

export function MinhasReservas() {
  const reservas = useQuery({ queryKey: ["minhas-reservas"], queryFn: listarMinhasReservas });
  const agora = new Date();

  if (reservas.isPending) return <p className="text-stone-600">Carregando suas reservas…</p>;
  if (reservas.error) return <Aviso tipo="erro">{mensagemDoErro(reservas.error)}</Aviso>;

  // A API já manda em ordem de início; aqui só separamos o que ainda vai acontecer.
  const proximas = reservas.data.filter((r) => new Date(r.fim) > agora);
  const anteriores = reservas.data.filter((r) => new Date(r.fim) <= agora).reverse();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Minhas reservas</h1>

      {reservas.data.length === 0 && (
        <Aviso tipo="info">
          Você ainda não tem reservas.{" "}
          <Link to="/agenda" className="font-semibold underline">
            Reserve um horário
          </Link>
          .
        </Aviso>
      )}

      {proximas.length > 0 && (
        <section aria-label="Próximas" className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-stone-700">Próximas</h2>
          {proximas.map((r) => (
            <CartaoReserva key={r.id} reserva={r} agora={agora} />
          ))}
        </section>
      )}

      {anteriores.length > 0 && (
        <section aria-label="Histórico" className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-stone-700">Histórico</h2>
          {anteriores.map((r) => (
            <CartaoReserva key={r.id} reserva={r} agora={agora} />
          ))}
        </section>
      )}
    </div>
  );
}

function CartaoReserva({ reserva, agora }: { reserva: Reserva; agora: Date }) {
  const queryClient = useQueryClient();
  const [confirmandoCancelamento, setConfirmandoCancelamento] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);

  const atualizar = () => {
    queryClient.invalidateQueries({ queryKey: ["minhas-reservas"] });
    queryClient.invalidateQueries({ queryKey: ["agenda"] });
  };

  const pagar = useMutation({
    mutationFn: () => pagarReserva(reserva.id),
    onSuccess: () => {
      setMensagem("Pagamento aprovado. Sua reserva está confirmada!");
      atualizar();
    },
  });

  const cancelar = useMutation({
    mutationFn: () => cancelarReserva(reserva.id),
    onSuccess: (resposta) => {
      setConfirmandoCancelamento(false);
      setMensagem(mensagemDoReembolso(resposta.reembolso));
      atualizar();
    },
    onError: () => setConfirmandoCancelamento(false),
  });

  const status = statusEfetivo(reserva, agora);
  const aindaNaoComecou = new Date(reserva.inicio) > agora;
  const podePagar = status === "PENDENTE";
  const podeCancelar = (status === "PENDENTE" || status === "CONFIRMADA") && aindaNaoComecou;
  const ocupado = pagar.isPending || cancelar.isPending;
  const erro = pagar.error ?? cancelar.error;
  const nomeDaQuadra = reserva.quadra?.nome ?? `Quadra ${reserva.quadraId}`;

  return (
    <article aria-label={`${nomeDaQuadra}, ${formatarDataHora(reserva.inicio)}`} className="flex flex-col gap-3 rounded-2xl border border-areia-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{nomeDaQuadra}</p>
          <p className="text-sm text-stone-600">
            {formatarDataHora(reserva.inicio)}–{formatarHora(reserva.fim)} · {formatarReais(reserva.valor)}
            {reserva.origem === "IA" && " · pedida com IA"}
          </p>
          {status === "PENDENTE" && reserva.expiraEm && (
            <p className="text-sm text-stone-600">Pague até {formatarHora(reserva.expiraEm)} ou a reserva expira.</p>
          )}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${ESTILO_STATUS[status]}`}>{ROTULO_STATUS[status]}</span>
      </div>

      {mensagem && <Aviso tipo="sucesso">{mensagem}</Aviso>}
      {erro && <Aviso tipo="erro">{mensagemDoErro(erro)}</Aviso>}

      {confirmandoCancelamento ? (
        <div className="flex flex-col gap-3 rounded-xl bg-areia-50 p-3">
          <p className="text-sm">
            {status === "CONFIRMADA"
              ? "Reembolso: 100% com 24h ou mais de antecedência, 50% entre 2h e 24h, nada com menos de 2h."
              : "A reserva ainda não foi paga, então não há reembolso."}{" "}
            Cancelar mesmo?
          </p>
          <div className="flex gap-2">
            <Botao variante="perigo" className="flex-1" onClick={() => cancelar.mutate()} disabled={ocupado}>
              {cancelar.isPending ? "Cancelando…" : "Sim, cancelar"}
            </Botao>
            <Botao variante="secundario" className="flex-1" onClick={() => setConfirmandoCancelamento(false)} disabled={ocupado}>
              Voltar
            </Botao>
          </div>
        </div>
      ) : (
        (podePagar || podeCancelar) && (
          <div className="flex gap-2">
            {podePagar && (
              <Botao
                className="flex-1"
                onClick={() => {
                  setMensagem(null);
                  pagar.mutate();
                }}
                disabled={ocupado}
              >
                {pagar.isPending ? "Pagando…" : `Pagar ${formatarReais(reserva.valor)}`}
              </Botao>
            )}
            {podeCancelar && (
              <Botao
                variante="secundario"
                className="flex-1"
                onClick={() => {
                  setMensagem(null);
                  setConfirmandoCancelamento(true);
                }}
                disabled={ocupado}
              >
                Cancelar
              </Botao>
            )}
          </div>
        )
      )}
    </article>
  );
}
