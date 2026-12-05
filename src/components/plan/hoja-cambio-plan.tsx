"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cambiarPlan, cotizarCambio, esperarCobro } from "@/api/pagos";
import type { Cobro, Periodo, Plan } from "@/api/tipos";
import { Boton } from "@/components/ui/boton";
import { Hoja } from "@/components/ui/hoja";
import { formatoDinero, formatoFechaLarga } from "@/lib/formato";
import { nombrePeriodo, nombrePlan, textoCotizacion } from "@/lib/plan";

export type DestinoPlan = { plan: Plan; periodo: Periodo };

/**
 * Confirmación de un cambio de plan (R54). Antes de confirmar muestra la cotización del
 * backend (B16.1): subir cobra hoy la diferencia; bajar se programa sin cobro.
 */
export function HojaCambioPlan({ destino, alCerrar }: { destino: DestinoPlan | null; alCerrar: () => void }) {
  return (
    <Hoja abierta={destino !== null} alCerrar={alCerrar} titulo="Cambiar de plan">
      {destino && (
        <ContenidoCambio key={`${destino.plan}-${destino.periodo}`} destino={destino} alCerrar={alCerrar} />
      )}
    </Hoja>
  );
}

function ContenidoCambio({ destino, alCerrar }: { destino: DestinoPlan; alCerrar: () => void }) {
  const clienteQuery = useQueryClient();
  const cotizacion = useQuery({
    queryKey: ["cotizacion", destino.plan, destino.periodo],
    queryFn: () => cotizarCambio(destino),
    gcTime: 0,
    retry: false,
  });

  const confirmar = useMutation({
    mutationFn: async (): Promise<{ programado: boolean; cobro: Cobro | null }> => {
      const respuesta = await cambiarPlan(destino);
      clienteQuery.setQueryData(["salon"], respuesta.salon);
      if (respuesta.resultado === "PROGRAMADO") return { programado: true, cobro: null };
      return { programado: false, cobro: respuesta.cobro ? await esperarCobro(respuesta.cobro) : null };
    },
    onSettled: () => {
      void clienteQuery.invalidateQueries({ queryKey: ["salon"] });
      void clienteQuery.invalidateQueries({ queryKey: ["cobros"] });
      void clienteQuery.invalidateQueries({ queryKey: ["catalogo"] });
    },
  });

  const nombreDestino = `${nombrePlan(destino.plan)} ${nombrePeriodo(destino.periodo)}`;

  if (confirmar.isSuccess) {
    const { programado, cobro } = confirmar.data;
    let titulo = "¡Listo!";
    let texto = `Ya tienes el plan ${nombreDestino}.`;
    if (programado && cotizacion.data) {
      titulo = "Cambio programado";
      texto = `Pasas a ${nombreDestino} el ${formatoFechaLarga(cotizacion.data.aplicaDesde).toLowerCase()}. Hasta entonces sigues con tu plan actual.`;
    } else if (cobro?.estado === "RECHAZADO") {
      titulo = "El pago no pasó";
      texto = `${cobro.motivo ?? "Wompi rechazó el pago."} Tu plan no cambió. Revisa tu medio de pago e intenta de nuevo.`;
    } else if (cobro?.estado === "PENDIENTE") {
      titulo = "Tu pago sigue en proceso";
      texto = "Wompi todavía no lo confirma. Tu plan cambia apenas se apruebe.";
    }
    return (
      <div aria-live="polite" className="flex flex-col gap-4 p-5">
        <p className="text-destacado font-semibold">{titulo}</p>
        <p className="text-cuerpo text-texto-2">{texto}</p>
        <Boton ancho="completo" onClick={alCerrar}>
          Listo
        </Boton>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-5">
      <p className="text-cuerpo">
        Vas a pasar al plan <span className="font-semibold">{nombreDestino}</span>.
      </p>
      {cotizacion.isPending && (
        <div
          aria-busy="true"
          aria-label="Calculando"
          className="h-16 animate-pulse rounded-grupo bg-superficie"
        />
      )}
      {cotizacion.isError && (
        <p role="alert" className="text-cuerpo text-peligro">
          {cotizacion.error.message}
        </p>
      )}
      {cotizacion.data && (
        <div className="flex flex-col gap-2 rounded-grupo bg-superficie p-4">
          <p className="text-cuerpo font-medium">{textoCotizacion(cotizacion.data)}</p>
          {cotizacion.data.resultado === "INMEDIATO" && cotizacion.data.credito > 0 && (
            <p className="text-nota text-texto-2">
              {formatoDinero(cotizacion.data.precio)} del plan nuevo menos{" "}
              {formatoDinero(cotizacion.data.credito)} que no alcanzaste a usar de tu plan actual. Se cobra a
              tu medio guardado.
            </p>
          )}
        </div>
      )}
      {confirmar.isError && (
        <p role="alert" className="text-rotulo text-peligro">
          {confirmar.error.message}
        </p>
      )}
      <Boton
        ancho="completo"
        disabled={!cotizacion.data || confirmar.isPending}
        onClick={() => confirmar.mutate()}
      >
        {confirmar.isPending
          ? "Procesando…"
          : cotizacion.data?.resultado === "INMEDIATO"
            ? `Pagar ${formatoDinero(cotizacion.data.monto)} y cambiar`
            : "Programar el cambio"}
      </Boton>
    </div>
  );
}
