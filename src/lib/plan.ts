import { z } from "zod";
import type { Cotizacion, EstadoCobro, OrigenCobro, Periodo, Plan, PlanPublico, Salon } from "@/api/tipos";
import { formatoDinero, formatoFechaLarga, sumarDias } from "./formato";

/**
 * Lógica de la pantalla de plan (SPEC-WEB §5.8). Los montos y las reglas los decide
 * el backend (R22, R54); aquí solo se decide qué mostrar y se valida antes de enviar.
 */

const NOMBRES: Record<Plan, string> = { GRATIS: "Gratis", SOLO: "Solo", EQUIPO: "Equipo" };

export function nombrePlan(plan: Plan): string {
  return NOMBRES[plan];
}

export function nombrePeriodo(periodo: Periodo): string {
  return periodo === "ANUAL" ? "anual" : "mensual";
}

/** Para el menú: "Gratis", "Solo", "Equipo · prueba". */
export function etiquetaPlan(salon: Pick<Salon, "plan" | "enPrueba">): string {
  return salon.enPrueba ? `${nombrePlan(salon.plan)} · prueba` : nombrePlan(salon.plan);
}

/** Días que quedan contando hoy. "Hasta el 17" con hoy 4 → 14. Nunca negativo. */
export function diasRestantes(vigenteHasta: string, hoy: string): number {
  const a = Date.parse(`${hoy}T00:00:00Z`);
  const b = Date.parse(`${vigenteHasta}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000) + 1);
}

/** Último día de la gracia (R51): 7 días después del último día pagado. */
export function finDeGracia(vigenteHasta: string): string {
  return sumarDias(vigenteHasta, 7);
}

export function tienePlanPagado(salon: Pick<Salon, "plan" | "enPrueba" | "vigenteHasta">): boolean {
  return salon.plan !== "GRATIS" && !salon.enPrueba && salon.vigenteHasta !== null;
}

export function precioDe(plan: PlanPublico, periodo: Periodo): number | null {
  return periodo === "ANUAL" ? plan.precioAnual : plan.precioMensual;
}

/** "$39.900 / mes", "$399.000 / año". */
export function textoPrecio(precio: number, periodo: Periodo): string {
  return `${formatoDinero(precio)} / ${periodo === "ANUAL" ? "año" : "mes"}`;
}

export type AccionPlan =
  | { tipo: "actual" }
  | { tipo: "contratar" }
  | { tipo: "cambiar" }
  | { tipo: "bloqueado"; razon: string }
  | { tipo: "ninguna" };

/**
 * Qué botón lleva la tarjeta de un plan (R48, R50, R54):
 * - Desde Gratis o en prueba se contrata.
 * - Con un plan pagado se cambia, salvo en gracia o sin renovación, que primero hay que resolver.
 * - Volver a Gratis no es un botón: se cancela la renovación.
 */
export function accionDePlan(salon: Salon, plan: Plan, periodo: Periodo, hoy: string): AccionPlan {
  if (plan === "GRATIS") {
    return salon.plan === "GRATIS" ? { tipo: "actual" } : { tipo: "ninguna" };
  }
  if (!tienePlanPagado(salon)) return { tipo: "contratar" };
  if (salon.plan === plan && salon.periodo === periodo) return { tipo: "actual" };
  if (salon.vigenteHasta !== null && salon.vigenteHasta < hoy) {
    return { tipo: "bloqueado", razon: "Actualiza tu medio de pago antes de cambiar de plan" };
  }
  if (!salon.renovacionAutomatica) {
    return { tipo: "bloqueado", razon: "Reanuda la renovación para cambiar de plan" };
  }
  return { tipo: "cambiar" };
}

/** Frase de la hoja de confirmación del cambio de plan, con los montos del backend (B16.1). */
export function textoCotizacion(c: Cotizacion): string {
  const destino = `${nombrePlan(c.plan)} ${nombrePeriodo(c.periodo)}`;
  if (c.resultado === "INMEDIATO") {
    return `Hoy pagas ${formatoDinero(c.monto)} y pasas a ${destino} desde hoy.`;
  }
  return `Pasas a ${destino} el ${formatoFechaLarga(c.aplicaDesde).toLowerCase()}. Hoy no pagas nada; ese día se cobran ${formatoDinero(c.precio)}.`;
}

const ORIGENES: Record<OrigenCobro, string> = {
  SUSCRIPCION: "Suscripción",
  RENOVACION: "Renovación",
  CAMBIO_PLAN: "Cambio de plan",
};

export function etiquetaOrigen(origen: OrigenCobro): string {
  return ORIGENES[origen];
}

const ESTADOS: Record<EstadoCobro, string> = {
  PENDIENTE: "En proceso",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
};

export function etiquetaEstado(estado: EstadoCobro): string {
  return ESTADOS[estado];
}

// ---------- Tarjeta y Nequi ----------

export function soloDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

/** "4242424242424242" → "4242 4242 4242 4242" mientras se escribe. */
export function formatoNumeroTarjeta(valor: string): string {
  return soloDigitos(valor)
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** "1230" → "12/30" mientras se escribe. */
export function formatoVencimiento(valor: string): string {
  const digitos = soloDigitos(valor).slice(0, 4);
  return digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
}

/** Algoritmo de Luhn: descarta errores de tipeo antes de llamar a Wompi. */
export function luhnValido(numero: string): boolean {
  const digitos = soloDigitos(numero);
  if (digitos.length < 13 || digitos.length > 19) return false;
  let suma = 0;
  for (let i = 0; i < digitos.length; i++) {
    let d = Number(digitos[digitos.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    suma += d;
  }
  return suma % 10 === 0;
}

/** "MM/AA" vigente: este mes todavía sirve. `hoy` es "AAAA-MM-DD". */
export function vencimientoValido(valor: string, hoy: string): boolean {
  const coincidencia = /^(\d{2})\/(\d{2})$/.exec(valor);
  if (!coincidencia) return false;
  const mes = Number(coincidencia[1]);
  const anio = 2000 + Number(coincidencia[2]);
  if (mes < 1 || mes > 12) return false;
  const [anioHoy, mesHoy] = hoy.split("-").map(Number);
  return anio > anioHoy || (anio === anioHoy && mes >= mesHoy);
}

/** Wompi exige las dos aceptaciones en cada fuente de pago (R48). */
const aceptaciones = {
  terminos: z.boolean().refine((v) => v, "Debes aceptar los términos de Wompi"),
  datos: z.boolean().refine((v) => v, "Debes autorizar el tratamiento de datos"),
};

export function esquemaTarjeta(hoy: string) {
  return z.object({
    numero: z.string().refine(luhnValido, "Revisa el número de la tarjeta"),
    vencimiento: z.string().refine((v) => vencimientoValido(v, hoy), "Revisa la fecha (MM/AA)"),
    cvc: z.string().regex(/^\d{3,4}$/, "3 o 4 dígitos"),
    titular: z
      .string()
      .trim()
      .min(5, "Escribe el nombre como aparece en la tarjeta")
      .max(60, "Máximo 60 caracteres"),
    ...aceptaciones,
  });
}

export type DatosFormularioTarjeta = z.infer<ReturnType<typeof esquemaTarjeta>>;

export const esquemaNequi = z.object({
  celular: z.string().refine((v) => /^3\d{9}$/.test(soloDigitos(v)), "Escribe tu celular de 10 dígitos"),
  ...aceptaciones,
});

export type DatosFormularioNequi = z.infer<typeof esquemaNequi>;

/** "3991111111" → "Nequi •••• 1111". */
export function descripcionNequi(celular: string): string {
  return `Nequi •••• ${soloDigitos(celular).slice(-4)}`;
}
