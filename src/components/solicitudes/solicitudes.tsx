"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { obtenerMiSalon } from "@/api/auth";
import { ErrorApi } from "@/api/cliente";
import { listarSolicitudes, marcarAtendida } from "@/api/solicitudes";
import type { SolicitudContacto } from "@/api/tipos";
import { CargandoLista, FalloCarga, ListaVacia } from "@/components/gestion/estados";
import { CabeceraPanel } from "@/components/panel/pantalla-pronto";
import { Boton } from "@/components/ui/boton";
import { useAhora } from "@/hooks/use-reloj";
import { enlaceWhatsapp } from "@/lib/agenda";
import {
  AYUDA_MOTIVO,
  ETIQUETA_MOTIVO,
  haceCuanto,
  leerContacto,
  mensajeRespuesta,
  separarMensajes,
  separarPorEstado,
} from "@/lib/solicitudes";
import { cn } from "@/lib/utils";

const CLAVE = ["solicitudes"] as const;
type Vista = "pendientes" | "atendidas";

/** Bandeja del chatbot (SPEC-WEB §5.7): pendientes primero, de la más reciente a la más antigua. */
export function Solicitudes() {
  const solicitudes = useQuery({ queryKey: CLAVE, queryFn: listarSolicitudes });
  const salon = useQuery({ queryKey: ["salon"], queryFn: obtenerMiSalon });
  const [vista, setVista] = useState<Vista>("pendientes");
  const [aviso, setAviso] = useState<string | null>(null);
  const { pendientes, atendidas } = separarPorEstado(solicitudes.data ?? []);
  const visibles = vista === "pendientes" ? pendientes : atendidas;

  return (
    <>
      <CabeceraPanel titulo="Solicitudes">
        <p className="text-cuerpo text-texto-2">
          Mensajes del chat de tu página que necesitan a una persona del salón.
        </p>
      </CabeceraPanel>

      <div className="flex max-w-3xl flex-col gap-4 px-5 pb-10 md:px-8">
        {solicitudes.isPending && <CargandoLista />}
        {solicitudes.isError && (
          <FalloCarga mensaje={solicitudes.error.message} alReintentar={() => void solicitudes.refetch()} />
        )}
        {solicitudes.data && (
          <>
            <div
              role="tablist"
              aria-label="Estado"
              className="grid grid-cols-2 gap-1 rounded-control bg-superficie-2 p-1"
            >
              {(
                [
                  ["pendientes", `Pendientes · ${pendientes.length}`],
                  ["atendidas", `Atendidas · ${atendidas.length}`],
                ] as const
              ).map(([valor, texto]) => (
                <button
                  key={valor}
                  type="button"
                  role="tab"
                  aria-selected={vista === valor}
                  onClick={() => setVista(valor)}
                  className={cn(
                    "min-h-9 rounded-[9px] text-rotulo font-semibold",
                    vista === valor ? "bg-superficie shadow-sm" : "text-texto-2",
                  )}
                >
                  {texto}
                </button>
              ))}
            </div>

            {aviso && (
              <p role="status" className="px-1 text-rotulo text-texto-2">
                {aviso}
              </p>
            )}

            {visibles.length === 0 &&
              (vista === "pendientes" ? (
                <ListaVacia
                  titulo="Estás al día"
                  texto="Cuando el chat de tu página no pueda resolver algo, la solicitud llegará aquí."
                />
              ) : (
                <ListaVacia
                  titulo="Nada por aquí"
                  texto="Las solicitudes que atiendas quedan en esta lista."
                />
              ))}

            <ul className="flex flex-col gap-3">
              {visibles.map((solicitud) => (
                <TarjetaSolicitud
                  key={solicitud.id}
                  solicitud={solicitud}
                  salon={salon.data?.nombre ?? "el salón"}
                  alAvisar={setAviso}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

function TarjetaSolicitud({
  solicitud,
  salon,
  alAvisar,
}: {
  solicitud: SolicitudContacto;
  salon: string;
  alAvisar: (aviso: string | null) => void;
}) {
  const clienteQuery = useQueryClient();
  const ahora = useAhora();
  const contacto = leerContacto(solicitud.clienteContacto);
  const mensajes = separarMensajes(solicitud.mensajes);
  const pendiente = solicitud.estado === "PENDIENTE";

  const atender = useMutation({
    mutationFn: () => marcarAtendida(solicitud.id),
    onMutate: async () => {
      alAvisar(null);
      await clienteQuery.cancelQueries({ queryKey: CLAVE });
      const antes = clienteQuery.getQueryData<SolicitudContacto[]>(CLAVE);
      clienteQuery.setQueryData<SolicitudContacto[]>(CLAVE, (lista) =>
        lista?.map((s) => (s.id === solicitud.id ? { ...s, estado: "ATENDIDA" } : s)),
      );
      return { antes };
    },
    onSuccess: () => alAvisar(`${solicitud.clienteNombre}: atendida`),
    onError: (fallo, _variables, contexto) => {
      // 409: alguien ya la atendió desde otro dispositivo; el estado nuevo es el correcto
      if (fallo instanceof ErrorApi && fallo.codigo === 409) {
        alAvisar("Esa solicitud ya estaba atendida.");
        return;
      }
      clienteQuery.setQueryData(CLAVE, contexto?.antes);
      alAvisar(fallo.message);
    },
    onSettled: () => void clienteQuery.invalidateQueries({ queryKey: CLAVE }),
  });

  return (
    <li className="flex flex-col gap-4 rounded-grupo bg-superficie p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-destacado font-semibold">{solicitud.clienteNombre}</span>
          <span className="truncate text-rotulo text-texto-2">
            {contacto.tipo === "telefono" ? contacto.enviar : contacto.valor}
          </span>
        </div>
        <span className="shrink-0 text-nota text-texto-2">
          {ahora ? haceCuanto(solicitud.fechaCreacion, ahora) : ""}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <span
          className={cn(
            "self-start rounded-full px-2.5 py-0.5 text-nota font-semibold",
            solicitud.motivo === "REGLA_DE_SEGURIDAD"
              ? "bg-aviso-fondo text-aviso"
              : "bg-acento-suave text-acento",
          )}
        >
          {ETIQUETA_MOTIVO[solicitud.motivo]}
        </span>
        <span className="text-nota text-texto-2">{AYUDA_MOTIVO[solicitud.motivo]}</span>
      </div>

      <ol aria-label="Mensajes del cliente" className="flex flex-col gap-1.5">
        {mensajes.map((mensaje, i) => (
          <li key={i} className="self-start rounded-2xl rounded-bl-md bg-fondo px-3 py-2 text-cuerpo">
            {mensaje}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        {contacto.tipo === "telefono" && (
          <>
            <Boton comoHijo variante="secundario">
              <a
                href={enlaceWhatsapp(contacto.enviar, mensajeRespuesta(solicitud.clienteNombre, salon))}
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp
              </a>
            </Boton>
            <Boton comoHijo variante="texto">
              <a href={`tel:${contacto.enviar}`}>Llamar</a>
            </Boton>
          </>
        )}
        {contacto.tipo === "correo" && (
          <Boton comoHijo variante="secundario">
            <a href={`mailto:${contacto.valor}`}>Escribir correo</a>
          </Boton>
        )}
        {pendiente && (
          <Boton className="ml-auto" disabled={atender.isPending} onClick={() => atender.mutate()}>
            Marcar como atendida
          </Boton>
        )}
      </div>
    </li>
  );
}
