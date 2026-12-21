import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { ErroApi, mensagemDoErro } from "../api/cliente";
import { interpretarPedido } from "../api/ia";
import type { Reserva } from "../api/tipos";
import { FormularioReserva } from "../agenda/FormularioReserva";
import { mensagemAoReservar, useReservar } from "../agenda/useReservar";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { formatarDataHora, formatarHora, formatarReais } from "../lib/fuso";

// Reservar escrevendo em português ("amanhã às 19h na quadra 2").
// 1) POST /ia/reservas/interpretar devolve uma PROPOSTA (não grava nada);
// 2) o aluno confere e confirma;
// 3) POST /reservas com origem "IA" cria a reserva, com as mesmas regras da reserva manual.
// Erros:
// - 503 IA_INDISPONIVEL: a IA está fora (ou sem chave). Não é culpa do aluno: em vez de erro,
//   aparece o formulário manual, com uma mensagem tranquila;
// - 422 (não entendi, hora quebrada, passado...): mostra a mensagem da API e MANTÉM o texto,
//   para o aluno só corrigir;
// - 409 ao confirmar: alguém reservou antes; avisa e a agenda é recarregada.

const LIMITE_DE_CARACTERES = 300;

function iaIndisponivel(erro: unknown) {
  return erro instanceof ErroApi && erro.status === 503 && erro.codigo === "IA_INDISPONIVEL";
}

export function ReservarComIa() {
  const [texto, setTexto] = useState("");
  const [modoManual, setModoManual] = useState(false);
  const [reservaFeita, setReservaFeita] = useState<Reserva | null>(null);

  const interpretar = useMutation({
    mutationFn: interpretarPedido,
    onSuccess: () => setReservaFeita(null),
    onError: (erro) => {
      if (iaIndisponivel(erro)) setModoManual(true);
    },
  });
  const confirmar = useReservar();

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    confirmar.reset();
    setReservaFeita(null);
    interpretar.mutate(texto);
  }

  function confirmarProposta() {
    const pedido = interpretar.data?.reserva;
    if (!pedido) return;
    confirmar.mutate(pedido, {
      onSuccess: (reserva) => {
        setReservaFeita(reserva);
        interpretar.reset(); // a proposta já virou reserva: some da tela
      },
      onError: () => interpretar.reset(), // a proposta ficou velha: o aluno pede de novo
    });
  }

  const proposta = interpretar.data;
  const erroParaMostrar = interpretar.error && !iaIndisponivel(interpretar.error) ? interpretar.error : null;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Pedir com IA</h1>
        <p className="text-sm text-stone-600">
          Escreva do seu jeito. Ex.: “amanhã às 19h, beach tennis” ou “sexta 8h na Quadra 2”.
        </p>
      </div>

      <form onSubmit={enviar} className="flex flex-col gap-3">
        <label htmlFor="pedido" className="text-sm font-medium text-stone-700">
          Seu pedido
        </label>
        <textarea
          id="pedido"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={LIMITE_DE_CARACTERES}
          rows={3}
          required
          className="rounded-xl border border-stone-300 bg-white p-3 text-base focus:border-mar-600 focus:outline-none focus:ring-2 focus:ring-mar-200"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-stone-500">
            {texto.length}/{LIMITE_DE_CARACTERES}
          </span>
          <Botao type="submit" disabled={interpretar.isPending || texto.trim() === ""}>
            {interpretar.isPending ? "Entendendo…" : "Ver proposta"}
          </Botao>
        </div>
      </form>

      {erroParaMostrar && <Aviso tipo="erro">{mensagemDoErro(erroParaMostrar)}</Aviso>}
      {confirmar.error && <Aviso tipo="erro">{mensagemAoReservar(confirmar.error)}</Aviso>}
      {reservaFeita && (
        <Aviso tipo="sucesso">
          Reserva feita para {formatarDataHora(reservaFeita.inicio)}.
          {reservaFeita.expiraEm && (
            <> Pague {formatarReais(reservaFeita.valor)} até {formatarHora(reservaFeita.expiraEm)} para confirmar.</>
          )}{" "}
          <Link to="/minhas-reservas" className="font-semibold underline">
            Ver minhas reservas
          </Link>
        </Aviso>
      )}

      {proposta && (
        <section aria-label="Proposta" className="flex flex-col gap-3 rounded-2xl border border-mar-200 bg-white p-4">
          <p className="text-sm text-stone-600">Entendi assim:</p>
          <p className="text-lg font-semibold">
            {proposta.quadra.nome} · {formatarDataHora(proposta.inicio)}–{formatarHora(proposta.fim)}
          </p>
          {proposta.disponivel && proposta.reserva ? (
            <Botao onClick={confirmarProposta} disabled={confirmar.isPending}>
              {confirmar.isPending ? "Reservando…" : "Confirmar reserva"}
            </Botao>
          ) : (
            <Aviso tipo="info">
              Esse horário já está ocupado. Tente outro horário ou{" "}
              <Link to="/agenda" className="font-semibold underline">
                veja a agenda
              </Link>
              .
            </Aviso>
          )}
        </section>
      )}

      {modoManual && (
        <section aria-label="Reserva manual" className="flex flex-col gap-4 border-t border-areia-200 pt-5">
          <Aviso tipo="info">
            A sugestão automática não está disponível agora. Sem problema: escolha a quadra e o horário abaixo.
          </Aviso>
          <FormularioReserva />
        </section>
      )}
    </div>
  );
}
