import { peticion } from "./cliente";
import type {
  Aceptacion,
  CambioMedio,
  CambioPlan,
  Cobro,
  Cotizacion,
  PlanPublico,
  Salon,
  SolicitudCambioPlan,
  SolicitudMedio,
  SolicitudSuscripcion,
} from "./tipos";

/** Planes y pagos del salón (SPEC-WEB §5.8, R45 a R54). Todo es solo para DUENO, salvo el catálogo de planes. */

export function listarPlanes(): Promise<PlanPublico[]> {
  return peticion<PlanPublico[]>("/api/publico/planes");
}

/** Llave pública y tokens de aceptación de Wompi. Los tokens son de un solo uso: se piden en cada intento. */
export function obtenerAceptacion(): Promise<Aceptacion> {
  return peticion<Aceptacion>("/api/pagos/aceptacion");
}

export function suscribir(solicitud: SolicitudSuscripcion): Promise<Cobro> {
  return peticion<Cobro>("/api/pagos/suscripcion", { metodo: "POST", cuerpo: solicitud });
}

export function cambiarMedio(solicitud: SolicitudMedio): Promise<CambioMedio> {
  return peticion<CambioMedio>("/api/pagos/medio", { metodo: "PUT", cuerpo: solicitud });
}

/** Lo que pasaría con el cambio, sin cobrar (B16.1). */
export function cotizarCambio(solicitud: SolicitudCambioPlan): Promise<Cotizacion> {
  return peticion<Cotizacion>("/api/pagos/cambio-plan/cotizar", { metodo: "POST", cuerpo: solicitud });
}

export function cambiarPlan(solicitud: SolicitudCambioPlan): Promise<CambioPlan> {
  return peticion<CambioPlan>("/api/pagos/cambio-plan", { metodo: "POST", cuerpo: solicitud });
}

export function cancelarCambioPlan(): Promise<Salon> {
  return peticion<Salon>("/api/pagos/cambio-plan", { metodo: "DELETE" });
}

export function cancelarRenovacion(): Promise<Salon> {
  return peticion<Salon>("/api/pagos/suscripcion/cancelar", { metodo: "POST" });
}

export function reanudarRenovacion(): Promise<Salon> {
  return peticion<Salon>("/api/pagos/suscripcion/reanudar", { metodo: "POST" });
}

export function iniciarPrueba(): Promise<Salon> {
  return peticion<Salon>("/api/pagos/prueba", { metodo: "POST" });
}

export function listarCobros(): Promise<Cobro[]> {
  return peticion<Cobro[]>("/api/pagos/cobros");
}

/** Si el cobro sigue pendiente, el backend le pregunta a Wompi (respaldo del webhook, R49). */
export function consultarCobro(id: number): Promise<Cobro> {
  return peticion<Cobro>(`/api/pagos/cobros/${id}`);
}

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

/** Consulta el cobro cada 2 s hasta que se resuelva o pase 1 minuto. Devuelve el último estado conocido. */
export async function esperarCobro(cobro: Cobro, { intervaloMs = 2000, intentos = 30 } = {}): Promise<Cobro> {
  let actual = cobro;
  for (let i = 0; i < intentos && actual.estado === "PENDIENTE"; i++) {
    await esperar(intervaloMs);
    actual = await consultarCobro(actual.id);
  }
  return actual;
}
