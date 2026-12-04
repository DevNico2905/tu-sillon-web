"use client";

import { useQuery } from "@tanstack/react-query";
import { obtenerMiSalon } from "@/api/auth";
import { obtenerCatalogo } from "@/api/publico";
import { listarSolicitudes } from "@/api/solicitudes";
import { useSesion } from "@/sesion/proveedor-sesion";

/**
 * Nombre del salón para el marco del panel. El dueño lo lee de /api/salon; el
 * estilista no tiene permiso ahí, así que lo toma del catálogo público (la misma
 * consulta que usa la agenda, para compartir la caché).
 */
export function useNombreSalon(): string | null {
  const { usuario } = useSesion();
  const esDueno = usuario.rol === "DUENO";
  const salon = useQuery({ queryKey: ["salon"], queryFn: obtenerMiSalon, enabled: esDueno });
  const catalogo = useQuery({
    queryKey: ["catalogo", usuario.salonSlug],
    queryFn: ({ signal }) => obtenerCatalogo(usuario.salonSlug, signal),
    staleTime: 5 * 60_000,
    enabled: !esDueno,
  });
  return (esDueno ? salon.data?.nombre : catalogo.data?.nombre) ?? null;
}

/** Solicitudes pendientes del chatbot para el contador del menú. Solo el dueño; se revisa cada minuto. */
export function usePendientes(): number {
  const { usuario } = useSesion();
  const solicitudes = useQuery({
    queryKey: ["solicitudes"],
    queryFn: listarSolicitudes,
    enabled: usuario.rol === "DUENO",
    refetchInterval: 60_000,
  });
  return solicitudes.data?.filter((s) => s.estado === "PENDIENTE").length ?? 0;
}
