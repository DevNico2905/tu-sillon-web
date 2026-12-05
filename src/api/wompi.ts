import { ErrorApi } from "./cliente";

/**
 * Tokenización directa con Wompi (R48). Es la única excepción a "todo pasa por
 * `peticion`": los datos de la tarjeta van del navegador a Wompi y nunca a la API
 * de Sillón. Usa solo la llave pública, que no es secreta; a la API llega el token.
 */

/** La llave pública dice el ambiente: pub_test_ → sandbox, pub_prod_ → producción. */
export function urlWompi(llavePublica: string): string {
  return llavePublica.startsWith("pub_prod_")
    ? "https://production.wompi.co/v1"
    : "https://sandbox.wompi.co/v1";
}

export interface DatosTarjeta {
  numero: string;
  cvc: string;
  mes: string;
  anio: string;
  titular: string;
}

export interface TarjetaTokenizada {
  token: string;
  /** Para mostrar, por ejemplo "VISA •••• 4242". */
  descripcion: string;
}

interface ErrorWompi {
  error?: { type?: string; reason?: string; messages?: Record<string, string[]> };
}

async function llamar<T>(url: string, llavePublica: string, cuerpo?: unknown): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      method: cuerpo ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${llavePublica}` },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi(0, "No pudimos conectar con Wompi. Revisa tu conexión e intenta de nuevo.");
  }
  const datos = (await respuesta.json().catch(() => ({}))) as T & ErrorWompi;
  if (!respuesta.ok) {
    throw new ErrorApi(respuesta.status, mensajeWompi(datos));
  }
  return datos;
}

/** Wompi responde los errores de validación por campo ({ number: ["…"] }): se traducen a algo útil. */
export function mensajeWompi(datos: ErrorWompi): string {
  const campos = Object.keys(datos.error?.messages ?? {});
  if (campos.includes("number")) return "Revisa el número de la tarjeta.";
  if (campos.includes("cvc")) return "Revisa el código de seguridad.";
  if (campos.includes("exp_month") || campos.includes("exp_year")) return "Revisa la fecha de vencimiento.";
  if (campos.includes("card_holder")) return "Escribe el nombre como aparece en la tarjeta.";
  if (campos.includes("phone_number")) return "Revisa el número de celular de Nequi.";
  return "Wompi no aceptó los datos. Revísalos e intenta de nuevo.";
}

export async function tokenizarTarjeta(
  llavePublica: string,
  tarjeta: DatosTarjeta,
): Promise<TarjetaTokenizada> {
  const respuesta = await llamar<{ data: { id: string; brand?: string; last_four?: string } }>(
    `${urlWompi(llavePublica)}/tokens/cards`,
    llavePublica,
    {
      number: tarjeta.numero,
      cvc: tarjeta.cvc,
      exp_month: tarjeta.mes,
      exp_year: tarjeta.anio,
      card_holder: tarjeta.titular,
    },
  );
  const { id, brand, last_four } = respuesta.data;
  const ultimos = last_four ?? tarjeta.numero.slice(-4);
  return { token: id, descripcion: `${(brand ?? "Tarjeta").toUpperCase()} •••• ${ultimos}` };
}

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * Suscribe la cuenta Nequi: Wompi le pide al dueño aprobarla en su app. Se consulta
 * cada 2 s hasta 2 minutos. Devuelve el token cuando queda APPROVED.
 */
export async function tokenizarNequi(
  llavePublica: string,
  celular: string,
  { intervaloMs = 2000, intentos = 60 } = {},
): Promise<string> {
  const base = urlWompi(llavePublica);
  const creado = await llamar<{ data: { id: string } }>(`${base}/tokens/nequi`, llavePublica, {
    phone_number: celular,
  });
  for (let i = 0; i < intentos; i++) {
    const consulta = await llamar<{ data: { status: string } }>(
      `${base}/tokens/nequi/${creado.data.id}`,
      llavePublica,
    );
    if (consulta.data.status === "APPROVED") return creado.data.id;
    if (consulta.data.status === "DECLINED") {
      throw new ErrorApi(409, "Nequi no aprobó la suscripción. Intenta de nuevo y apruébala en tu app.");
    }
    await esperar(intervaloMs);
  }
  throw new ErrorApi(
    408,
    "No vimos la aprobación en Nequi. Abre tu app Nequi, apruébala e intenta de nuevo.",
  );
}
