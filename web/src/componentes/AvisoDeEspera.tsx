import { useEffect, useState } from "react";
import { Aviso } from "./Aviso";

// Aparece quando uma espera passa de alguns segundos. Na hospedagem gratuita a API dorme sem uso
// e leva cerca de 1 minuto para acordar: sem o aviso, o login pareceria travado.
// Quem usa só precisa montar o componente enquanto espera; ao desmontar, o timer é cancelado.
export const ESPERA_ATE_AVISAR_EM_MS = 5_000;

export function AvisoDeEspera() {
  const [demorou, setDemorou] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDemorou(true), ESPERA_ATE_AVISAR_EM_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!demorou) return null;
  return (
    <Aviso tipo="info">
      Está demorando mais que o normal: o servidor pode estar acordando depois de um tempo parado. Isso leva
      cerca de 1 minuto; aguarde nesta tela.
    </Aviso>
  );
}
