import type { components } from "./esquema";

/**
 * Tipos de la API derivados de `esquema.ts` (generado). Aquí no se escribe
 * ningún campo a mano: solo se ajusta lo que springdoc no sabe expresar.
 *
 * springdoc marca opcional todo campo de una respuesta, aunque el backend
 * siempre lo envía. `Completo` los vuelve obligatorios; los pocos campos que
 * de verdad pueden venir en null se declaran aparte.
 */
type Esquemas = components["schemas"];

type Completo<T> = {
  [K in keyof T]-?: NonNullable<T[K]> extends (infer U)[]
    ? U extends object
      ? Completo<U>[]
      : U[]
    : NonNullable<T[K]> extends object
      ? Completo<NonNullable<T[K]>>
      : NonNullable<T[K]>;
};

type ConNulos<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };

export type Servicio = ConNulos<Completo<Esquemas["ServicioResponse"]>, "descripcion">;
export type EstilistaPublico = Completo<Esquemas["EstilistaPublicoResponse"]>;
export type Catalogo = Omit<Completo<Esquemas["CatalogoResponse"]>, "servicios"> & { servicios: Servicio[] };

/** `estilista` es null cuando se consulta sin elegir barbero (R40). */
export type Disponibilidad = ConNulos<Completo<Esquemas["DisponibilidadResponse"]>, "estilista">;

export type SolicitudReserva = Esquemas["CitaRequest"];
export type Cita = ConNulos<Completo<Esquemas["CitaResponse"]>, "nota">;

export type SolicitudChat = Esquemas["ChatRequest"];
export type TurnoChat = Esquemas["TurnoChat"];
export type RespuestaChat = Pick<Completo<Esquemas["ChatResponse"]>, "respuesta" | "escalado">;

export type RespuestaAuth = Completo<Esquemas["AuthResponse"]>;
export type Rol = RespuestaAuth["rol"];
export type Usuario = Pick<RespuestaAuth, "usuarioId" | "nombre" | "rol" | "salonId" | "salonSlug">;
export type SolicitudLogin = Esquemas["LoginRequest"];
export type SolicitudRegistro = Esquemas["RegistroRequest"];
/** En GRATIS no hay periodo ni vigencia; el medio, el próximo cobro y el cambio programado pueden no existir (R45 a R54). */
export type Salon = ConNulos<
  Completo<Esquemas["SalonResponse"]>,
  "periodo" | "vigenteHasta" | "medioPago" | "proximoCobro" | "planSiguiente" | "periodoSiguiente"
>;
export type Plan = Salon["plan"];
export type Periodo = NonNullable<Salon["periodo"]>;

export type EstadoCita = Cita["estado"];
export type SolicitudCambioEstado = Esquemas["CambioEstadoRequest"];
export type Recordatorio = Pick<
  Completo<Esquemas["RecordatorioResponse"]>,
  "citaId" | "telefonoCliente" | "mensaje"
>;

export type SolicitudServicio = Esquemas["ServicioRequest"];
export type Estilista = Completo<Esquemas["EstilistaResponse"]>;
export type SolicitudEstilista = Esquemas["EstilistaRequest"];
export type SolicitudEditarEstilista = Esquemas["EstilistaActualizacionRequest"];
export type Cliente = Completo<Esquemas["ClienteResponse"]>;
export type SolicitudDatosSalon = Esquemas["DatosSalonRequest"];
export type SolicitudConfiguracion = Esquemas["ConfiguracionRequest"];

/** Solicitud de contacto que dejó el chatbot (R30, R31). */
export type SolicitudContacto = Completo<Esquemas["SolicitudResponse"]>;
export type MotivoSolicitud = SolicitudContacto["motivo"];

/** Planes publicados (R45). En GRATIS no hay precios; sin límite de estilistas, maxEstilistas es null. */
export type PlanPublico = ConNulos<
  Completo<Esquemas["PlanResponse"]>,
  "precioMensual" | "precioAnual" | "maxEstilistas"
>;
export type Aceptacion = Completo<Esquemas["AceptacionResponse"]>;
export type MedioPago = Esquemas["SuscripcionRequest"]["medio"];
export type SolicitudSuscripcion = Esquemas["SuscripcionRequest"];
export type SolicitudMedio = Esquemas["MedioPagoRequest"];
export type SolicitudCambioPlan = Esquemas["CambioPlanRequest"];
export type Cobro = ConNulos<
  Completo<Esquemas["CobroResponse"]>,
  "medioDescripcion" | "motivo" | "fechaResolucion"
>;
export type OrigenCobro = Cobro["origen"];
export type EstadoCobro = Cobro["estado"];
export type CambioPlan = Omit<Completo<Esquemas["CambioPlanResponse"]>, "cobro" | "salon"> & {
  cobro: Cobro | null;
  salon: Salon;
};
export type CambioMedio = { salon: Salon; cobro: Cobro | null };
export type Cotizacion = Completo<Esquemas["CotizacionCambioResponse"]>;
