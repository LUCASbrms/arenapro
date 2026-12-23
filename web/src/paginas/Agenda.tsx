import { Link } from "react-router";
import { FormularioReserva } from "../agenda/FormularioReserva";

// Tela da agenda: escolher quadra e dia, ver os horários e reservar um horário livre.
// O atalho para a reserva com IA fica aqui no topo (saiu do menu de baixo, que no celular
// comporta só 4 itens: Agenda, Reservas, Aulas e Plano).
export function Agenda() {
  return (
    <div className="flex flex-col gap-4">
      <Link
        to="/reservar-ia"
        className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-mar-200 bg-mar-50 px-4 py-3 text-sm text-mar-800 hover:border-mar-600"
      >
        <span>Prefere pedir em texto?</span>
        <span className="font-semibold">Peça com IA →</span>
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">Agenda</h1>
        <p className="text-sm text-stone-600">Escolha a quadra, o dia e um horário livre. Cada reserva dura 1 hora.</p>
      </div>
      <FormularioReserva />
    </div>
  );
}
