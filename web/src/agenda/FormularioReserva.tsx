import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { mensagemDoErro } from "../api/cliente";
import { listarQuadras, listarTurmas } from "../api/quadras";
import { listarReservasDoDia } from "../api/reservas";
import type { Modalidade, Reserva } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { diaEmSaoPaulo, formatarDataHora, formatarDia, formatarHora, formatarReais, somarDias } from "../lib/fuso";
import { montarGrade, type EstadoHorario, type Horario } from "./montarGrade";
import { mensagemAoReservar, useReservar } from "./useReservar";

// Escolher quadra, dia e horário e reservar (origem MANUAL). Usado na Agenda e no plano B
// da tela da IA. Dados: GET /quadras, GET /turmas e GET /reservas?quadraId=&dia=.

const DIAS_MOSTRADOS = 14;

export const NOMES_MODALIDADE: Record<Modalidade, string> = {
  VOLEI: "Vôlei",
  FUTEVOLEI: "Futevôlei",
  BEACH_TENNIS: "Beach tennis",
  FUNCIONAL: "Funcional",
  BEACH_TENNIS_KIDS: "Beach tennis kids",
};

const ROTULO_ESTADO: Record<EstadoHorario, string> = {
  livre: "Livre",
  ocupado: "Ocupado",
  aula: "Aula",
  passou: "Encerrado",
};

const ESTILO_ESTADO: Record<EstadoHorario, string> = {
  livre: "border-mar-200 bg-white text-stone-900 hover:border-mar-600",
  ocupado: "border-stone-200 bg-stone-100 text-stone-400 line-through",
  aula: "border-areia-300 bg-areia-100 text-stone-500",
  passou: "border-stone-100 bg-stone-50 text-stone-300",
};

export function FormularioReserva() {
  const agora = new Date();
  const hoje = diaEmSaoPaulo(agora);

  const [quadraEscolhida, setQuadraEscolhida] = useState<number | null>(null);
  const [dia, setDia] = useState(hoje);
  const [selecionado, setSelecionado] = useState<Horario | null>(null);
  const [reservaFeita, setReservaFeita] = useState<Reserva | null>(null);

  const quadras = useQuery({ queryKey: ["quadras"], queryFn: listarQuadras });
  const turmas = useQuery({ queryKey: ["turmas"], queryFn: listarTurmas });
  // Sem escolha ainda: a primeira quadra da lista.
  const quadraId = quadraEscolhida ?? quadras.data?.[0]?.id ?? null;
  const quadra = quadras.data?.find((q) => q.id === quadraId);

  const agenda = useQuery({
    queryKey: ["agenda", quadraId, dia],
    queryFn: () => listarReservasDoDia(quadraId!, dia),
    enabled: quadraId !== null,
  });

  const reservar = useReservar();

  // Trocar de quadra ou de dia começa uma escolha nova.
  function recomecar() {
    setSelecionado(null);
    setReservaFeita(null);
    reservar.reset();
  }

  function confirmar() {
    if (!selecionado || quadraId === null) return;
    reservar.mutate(
      { quadraId, inicio: selecionado.inicio.toISOString(), origem: "MANUAL" },
      {
        onSuccess: (reserva) => {
          setReservaFeita(reserva);
          setSelecionado(null);
        },
        onError: () => setSelecionado(null),
      },
    );
  }

  if (quadras.isPending) return <p className="text-stone-600">Carregando quadras…</p>;
  if (quadras.error) return <Aviso tipo="erro">{mensagemDoErro(quadras.error)}</Aviso>;
  if (quadras.data.length === 0) return <Aviso tipo="info">Nenhuma quadra disponível no momento.</Aviso>;

  const grade =
    agenda.data && quadraId !== null
      ? montarGrade({ quadraId, dia, reservas: agenda.data, turmas: turmas.data ?? [], agora })
      : [];
  const dias = Array.from({ length: DIAS_MOSTRADOS }, (_, i) => somarDias(hoje, i));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <label htmlFor="quadra" className="text-sm font-medium text-stone-700">
          Quadra
        </label>
        <select
          id="quadra"
          value={quadraId ?? ""}
          onChange={(e) => {
            setQuadraEscolhida(Number(e.target.value));
            recomecar();
          }}
          className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-base"
        >
          {quadras.data.map((q) => (
            <option key={q.id} value={q.id}>
              {q.nome} · {q.modalidades.map((m) => NOMES_MODALIDADE[m]).join(", ")}
            </option>
          ))}
        </select>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-stone-700">Dia</legend>
        {/* Rolagem lateral no celular: 14 dias sem quebrar o layout. */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {dias.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === dia}
              onClick={() => {
                setDia(d);
                recomecar();
              }}
              className={`min-h-11 shrink-0 rounded-xl border px-3 text-sm ${
                d === dia ? "border-mar-600 bg-mar-600 text-white" : "border-stone-300 bg-white text-stone-700"
              }`}
            >
              {d === hoje ? "Hoje" : formatarDia(d)}
            </button>
          ))}
        </div>
      </fieldset>

      {reservaFeita && (
        <Aviso tipo="sucesso">
          Reserva feita: {quadra?.nome}, {formatarDataHora(reservaFeita.inicio)}.
          {reservaFeita.expiraEm && (
            <> Pague {formatarReais(reservaFeita.valor)} até {formatarHora(reservaFeita.expiraEm)} para confirmar.</>
          )}{" "}
          <Link to="/minhas-reservas" className="font-semibold underline">
            Ver minhas reservas
          </Link>
        </Aviso>
      )}
      {reservar.error && <Aviso tipo="erro">{mensagemAoReservar(reservar.error)}</Aviso>}

      <section aria-label="Horários">
        <h2 className="mb-2 text-sm font-medium text-stone-700">Horários · {formatarDia(dia)} (horário de Brasília)</h2>
        {agenda.isPending && <p className="text-stone-600">Carregando horários…</p>}
        {agenda.error && <Aviso tipo="erro">{mensagemDoErro(agenda.error)}</Aviso>}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {grade.map((h) => {
            const escolhido = selecionado?.hora === h.hora;
            return (
              <button
                key={h.hora}
                type="button"
                disabled={h.estado !== "livre" || reservar.isPending}
                aria-pressed={escolhido}
                aria-label={`${formatarHora(h.inicio)} – ${ROTULO_ESTADO[h.estado]}`}
                onClick={() => {
                  setSelecionado(h);
                  setReservaFeita(null);
                  reservar.reset();
                }}
                className={`flex min-h-14 flex-col items-center justify-center rounded-xl border text-sm ${
                  escolhido ? "border-mar-600 bg-mar-600 text-white" : ESTILO_ESTADO[h.estado]
                }`}
              >
                <span className="font-semibold">{formatarHora(h.inicio)}</span>
                <span className="text-xs">{ROTULO_ESTADO[h.estado]}</span>
              </button>
            );
          })}
        </div>
      </section>

      {selecionado && (
        <div className="sticky bottom-20 flex flex-col gap-3 rounded-2xl border border-mar-200 bg-white p-4 shadow-lg md:bottom-4">
          <p className="text-sm">
            <strong>{quadra?.nome}</strong> · {formatarDataHora(selecionado.inicio)} (1 hora)
          </p>
          <Botao onClick={confirmar} disabled={reservar.isPending}>
            {reservar.isPending ? "Reservando…" : "Confirmar reserva"}
          </Botao>
        </div>
      )}
    </div>
  );
}
