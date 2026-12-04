import type { MotivoSolicitud, SolicitudContacto } from "@/api/tipos";
import { formatoFechaMedia, formatoHora, hoyEnBogota, sumarDias, telefonoParaEnviar } from "./formato";

/** Lógica de la bandeja de solicitudes del chatbot (SPEC-WEB §5.7, R30, R31). */

export const ETIQUETA_MOTIVO: Record<MotivoSolicitud, string> = {
  PEDIDO_POR_IA: "El chat la pasó al salón",
  REGLA_DE_SEGURIDAD: "Preguntó por descuentos o promociones",
};

export const AYUDA_MOTIVO: Record<MotivoSolicitud, string> = {
  PEDIDO_POR_IA: "Quiere algo que el chat no hace, como agendar, cambiar o cancelar una cita.",
  REGLA_DE_SEGURIDAD: "El chat no promete descuentos: lo que se ofrezca lo decides tú.",
};

export type Contacto =
  | { tipo: "telefono"; valor: string; enviar: string }
  | { tipo: "correo"; valor: string }
  | { tipo: "otro"; valor: string };

/**
 * El cliente escribe su contacto a mano (máx. 120): puede ser un celular, un
 * correo o algo como "@usuario". Solo se ofrecen botones cuando es claro qué es.
 */
export function leerContacto(texto: string): Contacto {
  const valor = texto.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) return { tipo: "correo", valor };
  const digitos = valor.replace(/\D/g, "");
  if (/^\+?[\d\s().-]+$/.test(valor) && digitos.length >= 7 && digitos.length <= 15) {
    return { tipo: "telefono", valor, enviar: telefonoParaEnviar(valor) };
  }
  return { tipo: "otro", valor };
}

/** Los mensajes llegan unidos por saltos de línea; cada línea es un mensaje del cliente. */
export function separarMensajes(mensajes: string): string[] {
  return mensajes
    .split("\n")
    .map((linea) => linea.trim())
    .filter(Boolean);
}

const DESFASE_BOGOTA_MS = 5 * 60 * 60 * 1000;

/** "2026-12-04T09:15:00.123" (hora de Bogotá, sin zona) → instante en ms. */
function instanteBogota(fecha: string): number {
  return Date.parse(`${fecha.slice(0, 19)}Z`) + DESFASE_BOGOTA_MS;
}

/** "Hace un momento", "Hace 12 min", "Hace 3 h", "Ayer, 9:15 a. m." o "Mar 2 de dic, 9:15 a. m.". */
export function haceCuanto(fechaCreacion: string, ahora: Date): string {
  const minutos = Math.floor((ahora.getTime() - instanteBogota(fechaCreacion)) / 60_000);
  if (minutos < 1) return "Hace un momento";
  if (minutos < 60) return `Hace ${minutos} min`;
  const dia = fechaCreacion.slice(0, 10);
  const hoy = hoyEnBogota(ahora);
  if (dia === hoy) return `Hace ${Math.floor(minutos / 60)} h`;
  const hora = formatoHora(fechaCreacion);
  if (dia === sumarDias(hoy, -1)) return `Ayer, ${hora}`;
  return `${formatoFechaMedia(dia)}, ${hora}`;
}

export function separarPorEstado(solicitudes: SolicitudContacto[]) {
  return {
    pendientes: solicitudes.filter((s) => s.estado === "PENDIENTE"),
    atendidas: solicitudes.filter((s) => s.estado === "ATENDIDA"),
  };
}

/** Mensaje inicial de WhatsApp para responderle al cliente. */
export function mensajeRespuesta(cliente: string, salon: string): string {
  return `Hola ${cliente.trim().split(/\s+/)[0]}, te escribimos de ${salon} por tu mensaje en nuestra página.`;
}
