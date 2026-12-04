import { peticion } from "./cliente";
import type { SolicitudContacto } from "./tipos";

/** Bandeja del chatbot (SPEC-WEB §5.7). Solo DUENO. El backend las devuelve de la más reciente a la más antigua. */
export function listarSolicitudes(): Promise<SolicitudContacto[]> {
  return peticion<SolicitudContacto[]>("/api/solicitudes");
}

/** 409 si ya estaba atendida (por ejemplo, desde otro dispositivo). */
export function marcarAtendida(id: number): Promise<SolicitudContacto> {
  return peticion<SolicitudContacto>(`/api/solicitudes/${id}/atendida`, { metodo: "PATCH" });
}
