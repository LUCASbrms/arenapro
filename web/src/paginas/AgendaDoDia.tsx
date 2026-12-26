import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { montarDiaDoAdmin, type ItemDoDia } from "../agenda/montarDiaDoAdmin";
import { mensagemDoErro } from "../api/cliente";
import { listarTodasAsQuadras } from "../api/quadras";
import { listarAgendaDoDia, marcarNoShow } from "../api/reservas";
import { listarTurmas } from "../api/turmas";
import type { ReservaDoAdmin } from "../api/tipos";
import { Aviso } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Campo } from "../componentes/Campo";
import { Confirmacao } from "../componentes/Confirmacao";
import { diaEmSaoPaulo, formatarDia, formatarHora, somarDias } from "../lib/fuso";
import { ESTILOS_STATUS_RESERVA, NOMES_MODALIDADE, NOMES_STATUS_RESERVA } from "../lib/rotulos";

// Agenda do dono: tudo o que acontece no dia em todas as quadras, com o nome do cliente
// (GET /reservas/agenda, só ADMIN) e o botão de no-show. No celular, uma quadra embaixo da
// outra; no computador, lado a lado.

const UM_MINUTO = 60 * 1000;

export function AgendaDoDia() {
  const hoje = diaEmSaoPaulo(new Date());
  const [dia, setDia] = useState(hoje);

  const quadras = useQuery({ queryKey: ["quadras", "todas"], queryFn: listarTodasAsQuadras });
  const turmas = useQuery({ queryKey: ["turmas", "todas"], queryFn: () => listarTurmas() });
  const agenda = useQuery({
    queryKey: ["agenda-do-dia", dia],
    queryFn: () => listarAgendaDoDia(dia),
    // A API diz se dá para marcar no-show no momento da busca. Buscando a cada minuto, o botão
    // aparece logo depois que o jogo termina e some quando o prazo acaba.
    refetchInterval: UM_MINUTO,
  });

  const erro = quadras.error ?? turmas.error ?? agenda.error;
  const pronto = quadras.data && turmas.data && agenda.data;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Agenda do dia</h1>
        <p className="text-sm text-stone-600">Jogos e aulas de todas as quadras, no horário de Brasília.</p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <Botao variante="secundario" onClick={() => setDia(somarDias(dia, -1))}>
          ← Dia anterior
        </Botao>
        <Botao variante="secundario" onClick={() => setDia(hoje)} disabled={dia === hoje}>
          Hoje
        </Botao>
        <Botao variante="secundario" onClick={() => setDia(somarDias(dia, 1))}>
          Próximo dia →
        </Botao>
        {/* Apagar a data no campo devolve "": mantém o dia que estava. */}
        <Campo rotulo="Ir para a data" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      </div>

      <h2 className="text-lg font-semibold">
        {formatarDia(dia)}
        {dia === hoje && " (hoje)"}
      </h2>

      {erro && <Aviso tipo="erro">{mensagemDoErro(erro)}</Aviso>}
      {!pronto && !erro && <p className="text-stone-600">Carregando a agenda…</p>}

      {pronto && (
        <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
          {montarDiaDoAdmin({ dia, quadras: quadras.data, turmas: turmas.data, reservas: agenda.data }).map(({ quadra, itens }) => (
            <section key={quadra.id} aria-label={quadra.nome} className="flex flex-col gap-2">
              <h3 className="font-semibold">
                {quadra.nome}
                {!quadra.ativa && <span className="font-normal text-stone-600"> (desativada)</span>}
              </h3>
              {itens.length === 0 && (
                <p className="rounded-2xl border border-dashed border-stone-300 p-4 text-sm text-stone-600">Nada marcado neste dia.</p>
              )}
              {itens.map((item) =>
                item.tipo === "jogo" ? (
                  <CartaoJogo key={`jogo-${item.reserva.id}`} reserva={item.reserva} />
                ) : (
                  <CartaoDaAula key={`aula-${item.turma.id}`} item={item} />
                ),
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function CartaoDaAula({ item }: { item: Extract<ItemDoDia, { tipo: "aula" }> }) {
  return (
    <article className="rounded-2xl border border-areia-300 bg-areia-100 p-4 text-sm">
      <p className="font-semibold">
        {formatarHora(item.inicio)}–{formatarHora(item.fim)} · Aula
      </p>
      <p className="text-stone-700">
        {NOMES_MODALIDADE[item.turma.modalidade]} · Prof. {item.turma.professor.nome}
      </p>
    </article>
  );
}

function CartaoJogo({ reserva }: { reserva: ReservaDoAdmin }) {
  const queryClient = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);

  const noShow = useMutation({
    mutationFn: () => marcarNoShow(reserva.id),
    // Deu certo: o jogo muda de situação e o cliente entra no relatório do painel.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["relatorios"] }),
    // Nos dois casos a agenda na tela ficou velha. Ex. de erro: o prazo de 24h acabou entre
    // abrir a tela e clicar (409); a mensagem da API aparece e a lista é recarregada.
    onSettled: () => {
      setConfirmando(false);
      return queryClient.invalidateQueries({ queryKey: ["agenda-do-dia"] });
    },
  });

  const horario = `${formatarHora(reserva.inicio)}–${formatarHora(reserva.fim)}`;

  return (
    <article aria-label={`${horario}, ${reserva.cliente.nome}`} className="flex flex-col gap-3 rounded-2xl border border-areia-200 bg-white p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{horario}</p>
          <p className="text-stone-700">{reserva.cliente.nome}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${ESTILOS_STATUS_RESERVA[reserva.status]}`}>
          {NOMES_STATUS_RESERVA[reserva.status]}
        </span>
      </div>

      {noShow.isSuccess && <Aviso tipo="sucesso">No-show marcado. O valor pago fica com a arena.</Aviso>}
      {noShow.error && <Aviso tipo="erro">{mensagemDoErro(noShow.error)}</Aviso>}

      {/* A regra (até 24h depois do fim) é da API: ela manda pronto se dá para marcar. */}
      {reserva.podeMarcarNoShow &&
        (confirmando ? (
          <Confirmacao
            acao="Sim, não compareceu"
            acaoEmAndamento="Marcando…"
            perigo
            ocupado={noShow.isPending}
            onConfirmar={() => noShow.mutate()}
            onVoltar={() => setConfirmando(false)}
          >
            {reserva.cliente.nome} não apareceu? Não há reembolso e não dá para desfazer.
          </Confirmacao>
        ) : (
          <Botao variante="secundario" onClick={() => setConfirmando(true)}>
            Marcar no-show
          </Botao>
        ))}
    </article>
  );
}
