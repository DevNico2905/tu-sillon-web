// Pruebas de punta a punta del F6 (solicitudes y vista del estilista) contra el backend real (local).
//
// Requisitos:
//   1. Backend en http://localhost:8080 con http://localhost:3000 en CORS_ORIGENES.
//   2. Front en modo producción en http://localhost:3000:
//        NEXT_PUBLIC_API_URL=http://localhost:8080 pnpm build && pnpm start
//
// Uso:
//   node scripts/probar-f6.mjs
//   VER=1 node scripts/probar-f6.mjs      # abre el navegador para ver cada paso
//
// Prepara un salón nuevo por la API. La solicitud nace del chat real: si la IA no
// escala la conversación o no está disponible, esa parte sale como OMITIDA.
// "Tu siguiente cita" necesita un horario libre hoy; si ya es tarde, sale como OMITIDA.
// Límites del B4 que usa: 1 registro (máx. 3 por hora), 2 inicios de sesión y hasta 2 mensajes de chat.

import { chromium } from "playwright";

const FRONT = process.env.FRONT ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:8080";
const S = Date.now();
const CLAVE = "Clave-Segura-2026";
const DUENO = { email: `dueno-f6-${S}@prueba.co`, password: CLAVE };
const ESTILISTA = { email: `estilista-f6-${S}@prueba.co`, password: CLAVE };

let fallas = 0;
function revisar(condicion, descripcion) {
  console.log(`${condicion ? "OK   " : "FALLA"} ${descripcion}`);
  if (!condicion) fallas++;
}
const omitir = (descripcion) => console.log(`OMITIDA ${descripcion}`);

async function api(ruta, { metodo = "GET", cuerpo, token } = {}) {
  const respuesta = await fetch(API + ruta, {
    method: metodo,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await respuesta.text();
  const datos = texto ? JSON.parse(texto) : null;
  return { estado: respuesta.status, datos };
}

async function exigir(ruta, opciones) {
  const { estado, datos } = await api(ruta, opciones);
  if (estado >= 300)
    throw new Error(`${opciones?.metodo ?? "GET"} ${ruta} → ${estado} ${JSON.stringify(datos)}`);
  return datos;
}

async function entrar(pagina, cuenta) {
  await pagina.goto(`${FRONT}/entrar`);
  await pagina.fill("#email", cuenta.email);
  await pagina.fill("#password", cuenta.password);
  await pagina.getByRole("button", { name: "Entrar" }).click();
  await pagina.waitForURL(/\/panel\/agenda/);
}

const hoyBogota = () => new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);
const navegador = await chromium.launch({ headless: !process.env.VER, slowMo: process.env.VER ? 250 : 0 });

try {
  console.log("\n— Preparar datos por la API");
  const { token, salonSlug: slug } = await exigir("/api/auth/registro", {
    metodo: "POST",
    cuerpo: {
      salonNombre: `Prueba F6 ${S}`,
      ciudad: "Rionegro",
      direccion: "Calle 1 # 2-3",
      telefono: "+573001112233",
      nombre: "Dueño F6",
      ...DUENO,
    },
  });
  // Abre todos los días de 6 a. m. a 11 p. m. para que casi siempre haya un hueco hoy
  await exigir("/api/salon/configuracion", {
    metodo: "PUT",
    token,
    cuerpo: { horaApertura: "06:00:00", horaCierre: "23:00:00", abreDomingos: true, intervaloMinutos: 15 },
  });
  const servicio = await exigir("/api/servicios", {
    metodo: "POST",
    token,
    cuerpo: { nombre: "Corte clásico", duracionMinutos: 30, precio: 35000 },
  });
  const estilista = await exigir("/api/estilistas", {
    metodo: "POST",
    token,
    cuerpo: { nombre: "Laura Marín", ...ESTILISTA, servicioIds: [servicio.id] },
  });

  const disp = await exigir(
    `/api/publico/salones/${slug}/disponibilidad?servicioId=${servicio.id}&estilistaId=${estilista.id}&fecha=${hoyBogota()}`,
  );
  const hora = disp.horariosLibres[0];
  if (hora) {
    await exigir("/api/citas", {
      metodo: "POST",
      token,
      cuerpo: {
        clienteNombre: "Pedro Siguiente",
        clienteTelefono: "3001234567",
        servicioId: servicio.id,
        estilistaId: estilista.id,
        inicio: `${hoyBogota()}T${hora}`,
      },
    });
  }

  let escalada = false;
  for (const texto of [
    "Necesito cambiar mi cita de mañana para otra hora, ¿me pueden contactar?",
    "Quiero hablar con una persona del salón, por favor.",
  ]) {
    const chat = await api(`/api/publico/salones/${slug}/chat`, {
      metodo: "POST",
      cuerpo: {
        clienteNombre: "Camila Torres",
        clienteContacto: "310 444 5566",
        historial: [{ rol: "CLIENTE", texto }],
      },
    });
    if (chat.estado !== 200) {
      console.log(`      el chat respondió ${chat.estado}: ${chat.datos?.mensaje ?? ""}`);
      break;
    }
    if (chat.datos.escalado) {
      escalada = true;
      break;
    }
  }
  console.log(
    `OK    salón ${slug}${hora ? `, cita de hoy a las ${hora.slice(0, 5)}` : ""}${escalada ? " y una solicitud del chat" : ""}`,
  );

  console.log("\n— Dueño: solicitudes");
  const d = await (await navegador.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await entrar(d, DUENO);
  if (!escalada) {
    omitir("solicitudes: la IA no escaló la conversación o no está disponible");
    await d.goto(`${FRONT}/panel/solicitudes`);
    await d.getByText("Estás al día").waitFor();
    revisar(true, "sin solicitudes muestra 'Estás al día'");
  } else {
    const contador = d.locator("aside nav a", { hasText: "Solicitudes" }).locator("span[aria-label]");
    await contador.waitFor();
    revisar((await contador.innerText()) === "1", "el menú muestra 1 pendiente");
    await d.locator("aside nav a", { hasText: "Solicitudes" }).click();
    const tarjeta = d.locator("li", { hasText: "Camila Torres" }).first();
    await tarjeta.waitFor();
    const whatsapp = await tarjeta.getByRole("link", { name: "WhatsApp" }).getAttribute("href");
    revisar(
      whatsapp?.startsWith("https://wa.me/573104445566?text=Hola%20Camila") ?? false,
      "WhatsApp con +57 y saludo",
    );
    revisar((await tarjeta.locator("ol li").count()) >= 1, "muestra los mensajes del cliente");
    await tarjeta.getByRole("button", { name: "Marcar como atendida" }).click();
    await d.getByText("Camila Torres: atendida").waitFor();
    await d.getByRole("tab", { name: "Pendientes · 0" }).waitFor();
    revisar(true, "marcar como atendida la saca de pendientes");
    await d.reload();
    await d.getByRole("tab", { name: "Atendidas · 1" }).waitFor();
    revisar(true, "después de recargar sigue atendida (quedó guardado)");
  }

  console.log("\n— Estilista en celular");
  const e = await (await navegador.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await entrar(e, ESTILISTA);
  if (hora) {
    const tarjeta = e.locator("button[aria-label^='Tu siguiente cita']");
    await tarjeta.waitFor();
    revisar(
      (await tarjeta.innerText()).includes("Pedro Siguiente"),
      "arriba aparece 'Tu siguiente cita' con Pedro",
    );
    await tarjeta.click();
    await e.locator("dialog[open]").waitFor();
    revisar(true, "tocarla abre el detalle de la cita");
    await e.keyboard.press("Escape");
  } else {
    omitir("'Tu siguiente cita': no hay horarios libres hoy");
  }
  revisar(
    (await e.locator("nav[aria-label=Panel]:visible a", { hasText: "Solicitudes" }).count()) === 0,
    "la estilista no tiene la pestaña Solicitudes",
  );
  await e.goto(`${FRONT}/panel/mas`);
  await e.getByText("Página de reservas").waitFor();
  // El nombre del salón llega con el catálogo, un momento después del resto de la pantalla
  await e.getByText(`Estilista en Prueba F6 ${S}`).waitFor({ timeout: 10_000 });
  revisar(true, "'Más' muestra el salón donde trabaja");
  await e.goto(`${FRONT}/panel/solicitudes`);
  await e.getByText("No tienes acceso a esta sección").waitFor();
  revisar(true, "la estilista no entra a /panel/solicitudes");
} catch (error) {
  fallas++;
  console.error(`\nFALLA inesperada: ${error.message}`);
} finally {
  await navegador.close();
}

console.log(fallas === 0 ? "\nTodo en verde." : `\n${fallas} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
