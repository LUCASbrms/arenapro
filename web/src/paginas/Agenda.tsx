import { FormularioReserva } from "../agenda/FormularioReserva";

// Tela da agenda: escolher quadra e dia, ver os horários e reservar um horário livre.
export function Agenda() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Agenda</h1>
        <p className="text-sm text-stone-600">Escolha a quadra, o dia e um horário livre. Cada reserva dura 1 hora.</p>
      </div>
      <FormularioReserva />
    </div>
  );
}
