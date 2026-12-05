"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { obtenerMiSalon } from "@/api/auth";
import {
  cancelarCambioPlan,
  cancelarRenovacion,
  iniciarPrueba,
  listarCobros,
  listarPlanes,
  reanudarRenovacion,
} from "@/api/pagos";
import type { Cobro, Periodo, PlanPublico, Salon } from "@/api/tipos";
import { CargandoLista, FalloCarga, ListaVacia } from "@/components/gestion/estados";
import { CabeceraPanel } from "@/components/panel/pantalla-pronto";
import { Boton } from "@/components/ui/boton";
import { FilaDato, Grupo } from "@/components/ui/grupo";
import { Hoja } from "@/components/ui/hoja";
import { formatoDinero, formatoFechaLarga, formatoFechaMedia, hoyEnBogota } from "@/lib/formato";
import {
  accionDePlan,
  diasRestantes,
  etiquetaEstado,
  etiquetaOrigen,
  etiquetaPlan,
  nombrePeriodo,
  nombrePlan,
  precioDe,
  textoPrecio,
  tienePlanPagado,
} from "@/lib/plan";
import { cn } from "@/lib/utils";
import { AvisoGracia } from "./aviso-gracia";
import { HojaCambioPlan, type DestinoPlan } from "./hoja-cambio-plan";
import { HojaPago, type ModoPago } from "./hoja-pago";

/** Pantalla de plan (SPEC-WEB §5.8): plan actual, planes, pago y cobros (R45 a R54). */
export function PantallaPlan() {
  const salon = useQuery({ queryKey: ["salon"], queryFn: obtenerMiSalon });
  const planes = useQuery({ queryKey: ["planes"], queryFn: listarPlanes, staleTime: 10 * 60_000 });
  const [pago, setPago] = useState<ModoPago | null>(null);
  const [cambio, setCambio] = useState<DestinoPlan | null>(null);

  return (
    <>
      <CabeceraPanel titulo="Plan" />
      <div className="flex max-w-3xl flex-col gap-8 px-5 pb-10 md:px-8">
        {(salon.isPending || planes.isPending) && <CargandoLista filas={4} />}
        {salon.isError && (
          <FalloCarga mensaje={salon.error.message} alReintentar={() => void salon.refetch()} />
        )}
        {planes.isError && (
          <FalloCarga mensaje={planes.error.message} alReintentar={() => void planes.refetch()} />
        )}
        {salon.data && planes.data && (
          <>
            <TuPlan
              salon={salon.data}
              planes={planes.data}
              alCambiarMedio={(cobroInmediato) => setPago({ tipo: "medio", cobroInmediato })}
            />
            <Planes
              salon={salon.data}
              planes={planes.data}
              alContratar={(plan, periodo, precio) => setPago({ tipo: "contratar", plan, periodo, precio })}
              alCambiar={setCambio}
            />
            <Historial />
          </>
        )}
      </div>
      <HojaPago modo={pago} alCerrar={() => setPago(null)} />
      <HojaCambioPlan destino={cambio} alCerrar={() => setCambio(null)} />
    </>
  );
}

function useActualizarSalon() {
  const clienteQuery = useQueryClient();
  return (salon: Salon) => {
    clienteQuery.setQueryData(["salon"], salon);
    void clienteQuery.invalidateQueries({ queryKey: ["catalogo"] });
  };
}

// ---------------------------------------------------------------- Tu plan

function TuPlan({
  salon,
  planes,
  alCambiarMedio,
}: {
  salon: Salon;
  planes: PlanPublico[];
  alCambiarMedio: (cobroInmediato: number | null) => void;
}) {
  const hoy = hoyEnBogota();
  const pagado = tienePlanPagado(salon);
  const [confirmar, setConfirmar] = useState<"cancelar" | "reanudar" | "cancelar-cambio" | null>(null);
  const planSiguiente = salon.planSiguiente ?? salon.plan;
  const periodoSiguiente = salon.periodoSiguiente ?? salon.periodo;
  const publico = planes.find((p) => p.plan === planSiguiente);
  const montoProximo = publico && periodoSiguiente ? precioDe(publico, periodoSiguiente) : null;
  // En gracia, guardar el medio nuevo cobra la renovación de inmediato (R53)
  const cambiarMedio = () => alCambiarMedio(salon.enGracia ? montoProximo : null);

  return (
    <div className="flex flex-col gap-3">
      {salon.enGracia && (
        <div className="overflow-hidden rounded-grupo">
          <AvisoGracia salon={salon} conEnlace={false} />
          <div className="bg-peligro-fondo px-5 pb-4 md:px-8">
            <Boton variante="peligro" onClick={cambiarMedio} className="bg-fondo">
              Actualizar medio de pago
            </Boton>
          </div>
        </div>
      )}
      <Grupo rotulo="Tu plan">
        <div className="flex flex-col gap-1 border-b border-separador px-4 py-4">
          <p className="text-titulo font-bold">{etiquetaPlan(salon)}</p>
          {salon.plan === "GRATIS" && (
            <p className="text-cuerpo text-texto-2">
              Agenda, link de reservas, servicios, equipo y clientes. Sin asistente con IA.
            </p>
          )}
          {salon.enPrueba && salon.vigenteHasta && (
            <p className="text-cuerpo text-texto-2">
              Te quedan {diasRestantes(salon.vigenteHasta, hoy)} días de prueba. El{" "}
              {formatoFechaLarga(salon.vigenteHasta).toLowerCase()} vuelves a Gratis, sin perder tus datos, si
              no contratas un plan.
            </p>
          )}
        </div>
        <dl>
          {pagado && salon.periodo && <FilaDato etiqueta="Periodo">{nombrePeriodo(salon.periodo)}</FilaDato>}
          {pagado && salon.vigenteHasta && (
            <FilaDato etiqueta="Pagado hasta">{formatoFechaMedia(salon.vigenteHasta)}</FilaDato>
          )}
          {pagado && (
            <FilaDato etiqueta="Próximo cobro">
              {salon.proximoCobro
                ? `${formatoFechaMedia(salon.proximoCobro)}${montoProximo ? ` · ${formatoDinero(montoProximo)}` : ""}`
                : salon.renovacionAutomatica
                  ? "Sin más intentos"
                  : "No se renueva"}
            </FilaDato>
          )}
          {pagado && salon.medioPago && <FilaDato etiqueta="Medio de pago">{salon.medioPago}</FilaDato>}
        </dl>
        {salon.planSiguiente && salon.periodoSiguiente && salon.vigenteHasta && (
          <div className="flex flex-col items-start gap-2 border-t border-separador px-4 py-3">
            <p className="text-cuerpo">
              El {formatoFechaLarga(salon.vigenteHasta).toLowerCase()} es tu último día con{" "}
              {nombrePlan(salon.plan)}. Desde el día siguiente pasas a {nombrePlan(salon.planSiguiente)}{" "}
              {nombrePeriodo(salon.periodoSiguiente)}.
            </p>
            <Boton variante="texto" onClick={() => setConfirmar("cancelar-cambio")}>
              Cancelar el cambio
            </Boton>
          </div>
        )}
        {pagado && (
          <div className="flex flex-wrap gap-2 border-t border-separador px-4 py-3">
            {salon.renovacionAutomatica && (
              <Boton variante="secundario" onClick={cambiarMedio}>
                Cambiar medio de pago
              </Boton>
            )}
            {salon.renovacionAutomatica ? (
              <Boton variante="texto" onClick={() => setConfirmar("cancelar")}>
                Cancelar renovación
              </Boton>
            ) : (
              <Boton variante="secundario" onClick={() => setConfirmar("reanudar")}>
                Reanudar renovación
              </Boton>
            )}
          </div>
        )}
      </Grupo>
      <HojaConfirmar tipo={confirmar} salon={salon} alCerrar={() => setConfirmar(null)} />
    </div>
  );
}

const CONFIRMACIONES = {
  cancelar: {
    titulo: "Cancelar renovación",
    boton: "Cancelar renovación",
    accion: cancelarRenovacion,
    texto: (s: Salon) =>
      `Tu plan sigue hasta el ${s.vigenteHasta ? formatoFechaLarga(s.vigenteHasta).toLowerCase() : "final del periodo"} y después pasas a Gratis, sin perder tus citas, clientes ni equipo. Puedes reanudarla antes de esa fecha.`,
  },
  reanudar: {
    titulo: "Reanudar renovación",
    boton: "Reanudar",
    accion: reanudarRenovacion,
    texto: (s: Salon) =>
      `Tu plan se renovará solo el ${s.vigenteHasta ? formatoFechaLarga(s.vigenteHasta).toLowerCase() : "último día pagado"} con ${s.medioPago ?? "tu medio guardado"}.`,
  },
  "cancelar-cambio": {
    titulo: "Cancelar el cambio de plan",
    boton: "Cancelar el cambio",
    accion: cancelarCambioPlan,
    texto: (s: Salon) => `Sigues con ${nombrePlan(s.plan)} y la renovación cobrará ese mismo plan.`,
  },
} as const;

function HojaConfirmar({
  tipo,
  salon,
  alCerrar,
}: {
  tipo: keyof typeof CONFIRMACIONES | null;
  salon: Salon;
  alCerrar: () => void;
}) {
  const actualizar = useActualizarSalon();
  const accion = useMutation({
    mutationFn: () => CONFIRMACIONES[tipo ?? "cancelar"].accion(),
    onSuccess: (actualizado) => {
      actualizar(actualizado);
      alCerrar();
    },
  });
  const config = tipo ? CONFIRMACIONES[tipo] : null;
  return (
    <Hoja
      abierta={tipo !== null}
      alCerrar={() => {
        accion.reset();
        alCerrar();
      }}
      titulo={config?.titulo ?? ""}
    >
      {config && (
        <div className="flex flex-col gap-4 p-5">
          <p className="text-cuerpo">{config.texto(salon)}</p>
          {accion.isError && (
            <p role="alert" className="text-rotulo text-peligro">
              {accion.error.message}
            </p>
          )}
          <Boton
            variante={tipo === "reanudar" ? "principal" : "peligro"}
            ancho="completo"
            disabled={accion.isPending}
            onClick={() => accion.mutate()}
          >
            {accion.isPending ? "Guardando…" : config.boton}
          </Boton>
        </div>
      )}
    </Hoja>
  );
}

// ---------------------------------------------------------------- Planes

function Planes({
  salon,
  planes,
  alContratar,
  alCambiar,
}: {
  salon: Salon;
  planes: PlanPublico[];
  alContratar: (plan: PlanPublico["plan"], periodo: Periodo, precio: number) => void;
  alCambiar: (destino: DestinoPlan) => void;
}) {
  const [periodo, setPeriodo] = useState<Periodo>(salon.periodo ?? "MENSUAL");
  const actualizar = useActualizarSalon();
  const prueba = useMutation({ mutationFn: iniciarPrueba, onSuccess: actualizar });
  const hoy = hoyEnBogota();

  return (
    <section className="flex flex-col gap-3" aria-label="Planes">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 className="text-seccion font-bold">Planes</h2>
        <div
          role="group"
          aria-label="Periodo"
          className="grid grid-cols-2 gap-1 rounded-control bg-superficie-2 p-1"
        >
          {(["MENSUAL", "ANUAL"] as const).map((opcion) => (
            <button
              key={opcion}
              type="button"
              aria-pressed={periodo === opcion}
              onClick={() => setPeriodo(opcion)}
              className={cn(
                "min-h-9 rounded-control px-3 text-rotulo font-semibold",
                periodo === opcion ? "bg-fondo text-texto shadow-sm" : "text-texto-2",
              )}
            >
              {opcion === "MENSUAL" ? "Mensual" : "Anual"}
            </button>
          ))}
        </div>
      </div>
      <p className="-mt-1 px-1 text-nota text-texto-2">El plan anual cuesta 10 meses: te regalamos 2.</p>
      {prueba.isError && (
        <p role="alert" className="text-rotulo text-peligro">
          {prueba.error.message}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {planes.map((plan) => {
          const accion = accionDePlan(salon, plan.plan, periodo, hoy);
          const precio = precioDe(plan, periodo);
          const ofrecerPrueba = plan.plan === "EQUIPO" && salon.plan === "GRATIS" && !salon.pruebaUsada;
          return (
            <article
              key={plan.plan}
              aria-label={`Plan ${plan.nombre}`}
              className={cn(
                "flex flex-col gap-3 rounded-grupo bg-superficie p-5",
                accion.tipo === "actual" && "ring-2 ring-acento",
              )}
            >
              <div className="flex flex-col gap-1">
                <h3 className="text-destacado font-bold">{plan.nombre}</h3>
                <p className="text-seccion font-bold">
                  {precio === null ? "$0" : textoPrecio(precio, periodo)}
                </p>
                {precio !== null && periodo === "ANUAL" && (
                  <p className="text-nota text-texto-2">
                    Equivale a {formatoDinero(Math.round(precio / 12))} al mes
                  </p>
                )}
              </div>
              <ul className="flex flex-1 flex-col gap-1 text-cuerpo text-texto-2">
                <li>Agenda y link de reservas</li>
                <li>
                  {plan.maxEstilistas === null
                    ? "Estilistas sin límite"
                    : `${plan.maxEstilistas} estilista${plan.maxEstilistas === 1 ? "" : "s"} activo${plan.maxEstilistas === 1 ? "" : "s"}`}
                </li>
                <li>
                  {plan.incluyeIa ? "Asistente con IA en tu página y recordatorios" : "Sin asistente con IA"}
                </li>
              </ul>
              <div className="flex flex-col gap-2">
                {ofrecerPrueba && (
                  <Boton ancho="completo" disabled={prueba.isPending} onClick={() => prueba.mutate()}>
                    {prueba.isPending ? "Activando…" : "Probar 14 días gratis"}
                  </Boton>
                )}
                {accion.tipo === "actual" && (
                  <p className="text-center text-rotulo font-semibold text-acento">Tu plan actual</p>
                )}
                {accion.tipo === "contratar" && precio !== null && (
                  <Boton
                    variante={ofrecerPrueba ? "secundario" : "principal"}
                    ancho="completo"
                    onClick={() => alContratar(plan.plan, periodo, precio)}
                  >
                    Contratar
                  </Boton>
                )}
                {accion.tipo === "cambiar" && (
                  <Boton
                    variante="secundario"
                    ancho="completo"
                    onClick={() => alCambiar({ plan: plan.plan, periodo })}
                  >
                    Cambiar a este plan
                  </Boton>
                )}
                {accion.tipo === "bloqueado" && (
                  <p className="text-center text-nota text-texto-2">{accion.razon}</p>
                )}
                {accion.tipo === "ninguna" && plan.plan === "GRATIS" && (
                  <p className="text-center text-nota text-texto-2">
                    Para volver a Gratis, cancela la renovación
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Historial

function Historial() {
  const cobros = useQuery({ queryKey: ["cobros"], queryFn: listarCobros });
  return (
    <div className="flex flex-col gap-2">
      {cobros.isPending && <CargandoLista filas={2} />}
      {cobros.isError && (
        <FalloCarga mensaje={cobros.error.message} alReintentar={() => void cobros.refetch()} />
      )}
      {cobros.data?.length === 0 && (
        <ListaVacia titulo="Sin cobros todavía" texto="Aquí verás cada pago de tu plan y sus renovaciones." />
      )}
      {cobros.data && cobros.data.length > 0 && (
        <Grupo rotulo="Historial de cobros">
          <ul>
            {cobros.data.map((cobro) => (
              <FilaCobro key={cobro.id} cobro={cobro} />
            ))}
          </ul>
        </Grupo>
      )}
    </div>
  );
}

function FilaCobro({ cobro }: { cobro: Cobro }) {
  return (
    <li className="flex items-start justify-between gap-4 border-b border-separador px-4 py-3 last:border-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-cuerpo font-medium">
          {etiquetaOrigen(cobro.origen)} · {nombrePlan(cobro.plan)} {nombrePeriodo(cobro.periodo)}
        </p>
        <p className="text-nota text-texto-2">
          {formatoFechaMedia(cobro.fechaCreacion.slice(0, 10))}
          {cobro.medioDescripcion ? ` · ${cobro.medioDescripcion}` : ""}
          {cobro.intento > 1 ? ` · intento ${cobro.intento}` : ""}
        </p>
        {cobro.estado === "RECHAZADO" && cobro.motivo && (
          <p className="text-nota text-peligro">{cobro.motivo}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <p className="text-cuerpo font-semibold">{formatoDinero(cobro.monto)}</p>
        <p
          className={cn(
            "text-nota font-medium",
            cobro.estado === "APROBADO" && "text-exito",
            cobro.estado === "RECHAZADO" && "text-peligro",
            cobro.estado === "PENDIENTE" && "text-texto-2",
          )}
        >
          {etiquetaEstado(cobro.estado)}
        </p>
      </div>
    </li>
  );
}
