"use client";

import Link from "next/link";
import type { Salon } from "@/api/tipos";
import { formatoFechaLarga } from "@/lib/formato";
import { finDeGracia } from "@/lib/plan";

/**
 * Aviso de pago fallido (R52): el plan sigue activo durante la gracia, pero el dueño
 * tiene que actualizar el medio antes del día 8 o pasa a Gratis. Va en todo el panel.
 */
export function AvisoGracia({ salon, conEnlace = true }: { salon: Salon; conEnlace?: boolean }) {
  if (!salon.enGracia || salon.vigenteHasta === null) return null;
  const limite = formatoFechaLarga(finDeGracia(salon.vigenteHasta)).toLowerCase();
  return (
    <div
      role="alert"
      className="flex flex-col gap-1 bg-peligro-fondo px-5 py-3 text-peligro md:flex-row md:items-center md:justify-between md:px-8"
    >
      <p className="text-cuerpo">
        <span className="font-semibold">Tu último pago no pasó.</span> Actualiza tu medio de pago a más tardar
        el {limite} para no perder tu plan.
      </p>
      {conEnlace && (
        <Link href="/panel/plan" className="text-cuerpo font-semibold whitespace-nowrap underline">
          Actualizar medio de pago
        </Link>
      )}
    </div>
  );
}
