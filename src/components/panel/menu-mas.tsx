"use client";

import Link from "next/link";
import { Boton } from "@/components/ui/boton";
import { useCopiar } from "@/hooks/use-copiar";
import { useNombreSalon } from "@/hooks/use-panel";
import { seccionesDe } from "@/lib/navegacion-panel";
import { useSesion } from "@/sesion/proveedor-sesion";
import { CabeceraPanel } from "./pantalla-pronto";

/**
 * Pestaña "Más" del celular: las secciones que no caben en la barra, el enlace
 * de reservas del salón (para compartirlo con los clientes) y cerrar sesión.
 */
export function MenuMas() {
  const { usuario, salir } = useSesion();
  const nombreSalon = useNombreSalon();
  const { copiado, copiar } = useCopiar();
  const resto = seccionesDe(usuario.rol).filter((s) => !s.enPestanas);
  const rutaPublica = `/s/${usuario.salonSlug}`;

  return (
    <>
      <CabeceraPanel titulo="Más">
        <p className="text-cuerpo text-texto-2">
          {usuario.nombre}
          {usuario.rol === "ESTILISTA" && nombreSalon ? ` · Estilista en ${nombreSalon}` : ""}
        </p>
      </CabeceraPanel>
      <div className="flex flex-col gap-6 px-5 pb-10 md:px-8">
        {resto.length > 0 && (
          <ul className="overflow-hidden rounded-grupo bg-superficie">
            {resto.map((seccion) => (
              <li key={seccion.ruta} className="border-b border-separador last:border-0">
                <Link href={seccion.ruta} className="flex min-h-12 items-center px-4 text-destacado">
                  {seccion.titulo}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <section
          aria-label="Página de reservas"
          className="flex flex-col gap-3 rounded-grupo bg-superficie p-4"
        >
          <div className="flex flex-col gap-0.5">
            <span className="text-destacado font-semibold">Página de reservas</span>
            <span className="text-nota text-texto-2">
              Compártela con tus clientes para que reserven contigo en línea.
            </span>
          </div>
          <div className="flex gap-2">
            <Boton
              variante="secundario"
              onClick={() => void copiar(`${window.location.origin}${rutaPublica}`)}
            >
              {copiado ? "Copiado" : "Copiar enlace"}
            </Boton>
            <Boton comoHijo variante="texto">
              <a href={rutaPublica} target="_blank" rel="noreferrer">
                Abrir
              </a>
            </Boton>
          </div>
        </section>
        <button
          type="button"
          onClick={() => void salir()}
          className="min-h-12 rounded-grupo bg-superficie px-4 text-left text-destacado text-peligro"
        >
          Cerrar sesión
        </button>
      </div>
    </>
  );
}
