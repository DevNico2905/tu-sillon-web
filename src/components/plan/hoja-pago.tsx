"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Controller, useForm, type Control, type FieldValues, type Path } from "react-hook-form";
import { ErrorApi } from "@/api/cliente";
import { cambiarMedio, esperarCobro, obtenerAceptacion, suscribir } from "@/api/pagos";
import type { Aceptacion, Cobro, MedioPago, Periodo, Plan } from "@/api/tipos";
import { tokenizarNequi, tokenizarTarjeta } from "@/api/wompi";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { Grupo } from "@/components/ui/grupo";
import { Hoja } from "@/components/ui/hoja";
import { formatoDinero, hoyEnBogota } from "@/lib/formato";
import {
  descripcionNequi,
  esquemaNequi,
  esquemaTarjeta,
  formatoNumeroTarjeta,
  formatoVencimiento,
  nombrePeriodo,
  nombrePlan,
  soloDigitos,
  type DatosFormularioNequi,
  type DatosFormularioTarjeta,
} from "@/lib/plan";
import { cn } from "@/lib/utils";

/** Qué se paga: contratar un plan (R48) o cambiar el medio guardado, que en gracia cobra de inmediato (R53). */
export type ModoPago =
  | { tipo: "contratar"; plan: Plan; periodo: Periodo; precio: number }
  /** `cobroInmediato`: lo que se cobra al guardar si el salón está en gracia; null si no se cobra nada. */
  | { tipo: "medio"; cobroInmediato: number | null };

type Paso =
  { tipo: "formulario" } | { tipo: "nequi" } | { tipo: "cobrando" } | { tipo: "fin"; cobro: Cobro | null };

/**
 * Hoja de pago (SPEC-WEB §5.8). La tarjeta y Nequi se tokenizan directo con Wompi;
 * a la API solo llega el token. Las aceptaciones de Wompi se piden en cada intento,
 * porque son de un solo uso.
 */
export function HojaPago({ modo, alCerrar }: { modo: ModoPago | null; alCerrar: () => void }) {
  const titulo = modo?.tipo === "contratar" ? `Contratar ${nombrePlan(modo.plan)}` : "Medio de pago";
  return (
    <Hoja abierta={modo !== null} alCerrar={alCerrar} titulo={titulo}>
      {modo && <ContenidoPago modo={modo} alCerrar={alCerrar} />}
    </Hoja>
  );
}

function ContenidoPago({ modo, alCerrar }: { modo: ModoPago; alCerrar: () => void }) {
  const clienteQuery = useQueryClient();
  const [medio, setMedio] = useState<MedioPago>("CARD");
  const [paso, setPaso] = useState<Paso>({ tipo: "formulario" });
  // Solo para los enlaces de los términos; los tokens de aceptación se piden de nuevo al pagar
  const aceptacion = useQuery({
    queryKey: ["aceptacion"],
    queryFn: obtenerAceptacion,
    staleTime: 5 * 60_000,
  });

  const pagar = useMutation({
    mutationFn: async (
      entrada:
        { medio: "CARD"; datos: DatosFormularioTarjeta } | { medio: "NEQUI"; datos: DatosFormularioNequi },
    ) => {
      const acep = await obtenerAceptacion();
      let token: string;
      let descripcion: string;
      if (entrada.medio === "CARD") {
        const [mes, anio] = entrada.datos.vencimiento.split("/");
        const tarjeta = await tokenizarTarjeta(acep.llavePublica, {
          numero: soloDigitos(entrada.datos.numero),
          cvc: entrada.datos.cvc,
          mes,
          anio,
          titular: entrada.datos.titular.trim(),
        });
        token = tarjeta.token;
        descripcion = tarjeta.descripcion;
      } else {
        setPaso({ tipo: "nequi" });
        token = await tokenizarNequi(acep.llavePublica, soloDigitos(entrada.datos.celular));
        descripcion = descripcionNequi(entrada.datos.celular);
      }
      setPaso({ tipo: "cobrando" });
      const base = {
        medio: entrada.medio,
        token,
        aceptacion: acep.aceptacion,
        aceptacionDatos: acep.aceptacionDatos,
        descripcionMedio: descripcion,
      };
      if (modo.tipo === "contratar") {
        return esperarCobro(await suscribir({ ...base, plan: modo.plan, periodo: modo.periodo }));
      }
      const cambio = await cambiarMedio(base);
      clienteQuery.setQueryData(["salon"], cambio.salon);
      return cambio.cobro ? esperarCobro(cambio.cobro) : null;
    },
    onSuccess: (cobro) => setPaso({ tipo: "fin", cobro }),
    onError: () => setPaso({ tipo: "formulario" }),
    onSettled: () => {
      void clienteQuery.invalidateQueries({ queryKey: ["salon"] });
      void clienteQuery.invalidateQueries({ queryKey: ["cobros"] });
      void clienteQuery.invalidateQueries({ queryKey: ["catalogo"] });
    },
  });

  if (paso.tipo === "nequi") {
    return (
      <Espera titulo="Aprueba en tu app Nequi">
        Te llegó una notificación de Nequi para autorizar a Sillón. Ábrela y apruébala; aquí seguimos solos.
      </Espera>
    );
  }
  if (paso.tipo === "cobrando") {
    return (
      <Espera titulo="Procesando el pago…">Estamos confirmando con Wompi. Puede tardar unos segundos.</Espera>
    );
  }
  if (paso.tipo === "fin") {
    return (
      <Resultado
        modo={modo}
        cobro={paso.cobro}
        alReintentar={() => {
          pagar.reset();
          setPaso({ tipo: "formulario" });
        }}
        alCerrar={alCerrar}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5 overflow-y-auto p-5">
      {modo.tipo === "contratar" ? (
        <p className="text-cuerpo">
          Plan <span className="font-semibold">{nombrePlan(modo.plan)}</span> {nombrePeriodo(modo.periodo)}:{" "}
          <span className="font-semibold">{formatoDinero(modo.precio)}</span>. Se renueva solo cada{" "}
          {modo.periodo === "ANUAL" ? "año" : "mes"} con este medio y lo puedes cancelar cuando quieras.
        </p>
      ) : (
        <p className="text-cuerpo">
          {modo.cobroInmediato !== null
            ? `Como tu último pago no pasó, al guardar este medio cobramos la renovación de ${formatoDinero(modo.cobroInmediato)}. Las siguientes también se cobrarán aquí.`
            : "Las próximas renovaciones se cobrarán a este medio. Hoy no se cobra nada."}
        </p>
      )}

      <div
        role="group"
        aria-label="Medio de pago"
        className="grid grid-cols-2 gap-1 rounded-control bg-superficie-2 p-1"
      >
        {(["CARD", "NEQUI"] as const).map((opcion) => (
          <button
            key={opcion}
            type="button"
            aria-pressed={medio === opcion}
            onClick={() => setMedio(opcion)}
            className={cn(
              "min-h-10 rounded-control text-cuerpo font-semibold",
              medio === opcion ? "bg-fondo text-texto shadow-sm" : "text-texto-2",
            )}
          >
            {opcion === "CARD" ? "Tarjeta" : "Nequi"}
          </button>
        ))}
      </div>

      {aceptacion.isError && (
        <p role="alert" className="text-rotulo text-peligro">
          {aceptacion.error instanceof ErrorApi && aceptacion.error.codigo === 503
            ? "Los pagos no están disponibles en este momento. Intenta más tarde."
            : aceptacion.error.message}
        </p>
      )}

      {medio === "CARD" ? (
        <FormularioTarjeta
          aceptacion={aceptacion.data}
          error={pagar.error}
          pendiente={pagar.isPending}
          textoBoton={textoPagar(modo, "Guardar tarjeta")}
          alEnviar={(datos) => pagar.mutate({ medio: "CARD", datos })}
        />
      ) : (
        <FormularioNequi
          aceptacion={aceptacion.data}
          error={pagar.error}
          pendiente={pagar.isPending}
          textoBoton={textoPagar(modo, "Guardar Nequi")}
          alEnviar={(datos) => pagar.mutate({ medio: "NEQUI", datos })}
        />
      )}
      <p className="text-nota text-texto-2">
        Los pagos los procesa Wompi (Bancolombia). Los datos de tu tarjeta van directo a Wompi y Sillón nunca
        los guarda.
      </p>
    </div>
  );
}

function textoPagar(modo: ModoPago, guardar: string): string {
  if (modo.tipo === "contratar") return `Pagar ${formatoDinero(modo.precio)}`;
  return modo.cobroInmediato !== null ? `Guardar y pagar ${formatoDinero(modo.cobroInmediato)}` : guardar;
}

interface PropsFormulario<T> {
  aceptacion: Aceptacion | undefined;
  error: Error | null;
  pendiente: boolean;
  textoBoton: string;
  alEnviar: (datos: T) => void;
}

function FormularioTarjeta({
  aceptacion,
  error,
  pendiente,
  textoBoton,
  alEnviar,
}: PropsFormulario<DatosFormularioTarjeta>) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<DatosFormularioTarjeta>({
    resolver: zodResolver(esquemaTarjeta(hoyEnBogota())),
    defaultValues: { numero: "", vencimiento: "", cvc: "", titular: "", terminos: false, datos: false },
  });
  return (
    <form noValidate aria-label="Tarjeta" onSubmit={handleSubmit(alEnviar)} className="flex flex-col gap-4">
      <Grupo>
        <Campo id="tarjeta-numero" etiqueta="Número de la tarjeta" error={errors.numero?.message}>
          <Controller
            control={control}
            name="numero"
            render={({ field }) => (
              <Entrada
                id="tarjeta-numero"
                inputMode="numeric"
                autoComplete="cc-number"
                placeholder="4242 4242 4242 4242"
                value={field.value}
                onChange={(e) => field.onChange(formatoNumeroTarjeta(e.target.value))}
                onBlur={field.onBlur}
              />
            )}
          />
        </Campo>
        <div className="grid grid-cols-2 border-b border-separador [&>div]:border-b-0">
          <Campo id="tarjeta-vencimiento" etiqueta="Vence" error={errors.vencimiento?.message}>
            <Controller
              control={control}
              name="vencimiento"
              render={({ field }) => (
                <Entrada
                  id="tarjeta-vencimiento"
                  inputMode="numeric"
                  autoComplete="cc-exp"
                  placeholder="MM/AA"
                  value={field.value}
                  onChange={(e) => field.onChange(formatoVencimiento(e.target.value))}
                  onBlur={field.onBlur}
                />
              )}
            />
          </Campo>
          <Campo id="tarjeta-cvc" etiqueta="Código (CVC)" error={errors.cvc?.message}>
            <Entrada
              id="tarjeta-cvc"
              inputMode="numeric"
              autoComplete="cc-csc"
              maxLength={4}
              {...register("cvc")}
            />
          </Campo>
        </div>
        <Campo id="tarjeta-titular" etiqueta="Nombre en la tarjeta" error={errors.titular?.message}>
          <Entrada id="tarjeta-titular" autoComplete="cc-name" {...register("titular")} />
        </Campo>
      </Grupo>
      <Aceptaciones
        control={control}
        aceptacion={aceptacion}
        errores={[errors.terminos?.message, errors.datos?.message]}
      />
      <ErrorYBoton error={error} pendiente={pendiente} texto={textoBoton} />
    </form>
  );
}

function FormularioNequi({
  aceptacion,
  error,
  pendiente,
  textoBoton,
  alEnviar,
}: PropsFormulario<DatosFormularioNequi>) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<DatosFormularioNequi>({
    resolver: zodResolver(esquemaNequi),
    defaultValues: { celular: "", terminos: false, datos: false },
  });
  return (
    <form noValidate aria-label="Nequi" onSubmit={handleSubmit(alEnviar)} className="flex flex-col gap-4">
      <Grupo>
        <Campo
          id="nequi-celular"
          etiqueta="Celular de tu cuenta Nequi"
          error={errors.celular?.message}
          ayuda="Te llegará una notificación para aprobar las renovaciones."
        >
          <Entrada
            id="nequi-celular"
            inputMode="numeric"
            autoComplete="tel-national"
            {...register("celular")}
          />
        </Campo>
      </Grupo>
      <Aceptaciones
        control={control}
        aceptacion={aceptacion}
        errores={[errors.terminos?.message, errors.datos?.message]}
      />
      <ErrorYBoton error={error} pendiente={pendiente} texto={textoBoton} />
    </form>
  );
}

/** Las dos aceptaciones que Wompi exige, con sus enlaces (R48). */
function Aceptaciones<T extends FieldValues & { terminos: boolean; datos: boolean }>({
  control,
  aceptacion,
  errores,
}: {
  control: Control<T>;
  aceptacion: Aceptacion | undefined;
  errores: (string | undefined)[];
}) {
  const casillas: { nombre: Path<T>; texto: ReactNode }[] = [
    {
      nombre: "terminos" as Path<T>,
      texto: (
        <>
          Acepto los{" "}
          <EnlaceExterno href={aceptacion?.enlaceTerminos}>términos y condiciones de Wompi</EnlaceExterno>
        </>
      ),
    },
    {
      nombre: "datos" as Path<T>,
      texto: (
        <>
          Autorizo el{" "}
          <EnlaceExterno href={aceptacion?.enlaceDatos}>tratamiento de mis datos personales</EnlaceExterno>
        </>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      {casillas.map((casilla, i) => (
        <Controller
          key={casilla.nombre}
          control={control}
          name={casilla.nombre}
          render={({ field }) => (
            <div className="flex flex-col gap-1">
              <label className="flex items-start gap-3 text-cuerpo">
                <input
                  type="checkbox"
                  checked={field.value === true}
                  onChange={(e) => field.onChange(e.target.checked)}
                  className="mt-1 size-5 shrink-0 accent-acento"
                />
                <span>{casilla.texto}</span>
              </label>
              {errores[i] && (
                <p role="alert" className="pl-8 text-nota text-peligro">
                  {errores[i]}
                </p>
              )}
            </div>
          )}
        />
      ))}
    </div>
  );
}

function EnlaceExterno({ href, children }: { href: string | undefined; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-acento underline">
      {children}
    </a>
  );
}

function ErrorYBoton({
  error,
  pendiente,
  texto,
}: {
  error: Error | null;
  pendiente: boolean;
  texto: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-rotulo text-peligro">
          {error.message}
        </p>
      )}
      <Boton type="submit" ancho="completo" disabled={pendiente}>
        {pendiente ? "Procesando…" : texto}
      </Boton>
    </div>
  );
}

function Espera({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div aria-live="polite" aria-busy="true" className="flex flex-col items-center gap-3 p-8 text-center">
      <div
        aria-hidden
        className="size-8 animate-spin rounded-full border-2 border-superficie-2 border-t-acento"
      />
      <p className="text-destacado font-semibold">{titulo}</p>
      <p className="text-cuerpo text-texto-2">{children}</p>
    </div>
  );
}

function Resultado({
  modo,
  cobro,
  alReintentar,
  alCerrar,
}: {
  modo: ModoPago;
  cobro: Cobro | null;
  alReintentar: () => void;
  alCerrar: () => void;
}) {
  let titulo: string;
  let texto: string;
  let reintentar = false;
  if (cobro === null) {
    titulo = "Medio de pago actualizado";
    texto = "Las próximas renovaciones se cobrarán a este medio.";
  } else if (cobro.estado === "APROBADO") {
    titulo = "¡Pago aprobado!";
    texto = `Tu plan ${nombrePlan(cobro.plan)} ${nombrePeriodo(cobro.periodo)} está activo.`;
  } else if (cobro.estado === "RECHAZADO") {
    titulo = "El pago no pasó";
    texto = cobro.motivo ?? "Wompi rechazó el pago.";
    reintentar = true;
  } else {
    titulo = "Tu pago sigue en proceso";
    texto = "Wompi todavía no lo confirma. Lo verás en el historial de cobros apenas se resuelva.";
  }
  return (
    <div aria-live="polite" className="flex flex-col gap-4 p-5">
      <p className="text-destacado font-semibold">{titulo}</p>
      <p className="text-cuerpo text-texto-2">{texto}</p>
      {reintentar && (
        <Boton ancho="completo" onClick={alReintentar}>
          {modo.tipo === "contratar" ? "Intentar con otro medio" : "Intentar de nuevo"}
        </Boton>
      )}
      <Boton variante={reintentar ? "secundario" : "principal"} ancho="completo" onClick={alCerrar}>
        {reintentar ? "Cerrar" : "Listo"}
      </Boton>
    </div>
  );
}
