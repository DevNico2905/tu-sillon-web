// Pruebas de punta a punta del F5 (plan y pagos) contra el backend local y el SANDBOX real de Wompi.
//
// Requisitos:
//   1. Backend en http://localhost:8080 con el B16.1, las llaves de prueba de Wompi en secrets.properties
//      y http://localhost:3000 en CORS_ORIGENES.
//   2. Front en modo producción en http://localhost:3000:
//        NEXT_PUBLIC_API_URL=http://localhost:8080 pnpm build && pnpm start
//   3. Docker con el contenedor sillon-postgres (compose.yaml del backend): el último bloque mueve la fecha
//      de vencimiento para simular un pago fallido. Sin Docker, ese bloque sale como OMITIDO.
//
// Uso:
//   node scripts/probar-f5.mjs
//   VER=1 node scripts/probar-f5.mjs      # abre el navegador para ver cada paso
//
// Usa 1 registro (máx. 3 por hora) y 1 inicio de sesión. Las tarjetas de prueba de Wompi:
// 4242 4242 4242 4242 se aprueba y 4111 1111 1111 1111 se rechaza.

import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const FRONT = process.env.FRONT ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:8080";
const S = Date.now();
const DUENO = { email: `dueno-f5-${S}@prueba.co`, password: "Clave-Segura-2026" };
const ESPERA_PAGO = 70_000;

let fallas = 0;
function revisar(condicion, descripcion) {
  console.log(`${condicion ? "OK   " : "FALLA"} ${descripcion}`);
  if (!condicion) fallas++;
}
const omitir = (descripcion) => console.log(`OMITIDA ${descripcion}`);

async function exigir(ruta, { metodo = "GET", cuerpo, token } = {}) {
  const respuesta = await fetch(API + ruta, {
    method: metodo,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await respuesta.text();
  const datos = texto ? JSON.parse(texto) : null;
  if (respuesta.status >= 300) throw new Error(`${metodo} ${ruta} → ${respuesta.status} ${texto}`);
  return datos;
}

const visible = (localizador, timeout = 10_000) =>
  localizador
    .first()
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);

/** Llena la hoja de pago con una tarjeta de prueba y paga. */
async function pagarConTarjeta(hoja, numero) {
  await hoja.getByLabel("Número de la tarjeta").fill(numero);
  await hoja.getByLabel("Vence").fill("1230");
  await hoja.getByLabel("Código (CVC)").fill("123");
  await hoja.getByLabel("Nombre en la tarjeta").fill("Prueba Sillon");
  await hoja.getByLabel(/términos y condiciones/).check();
  await hoja.getByLabel(/tratamiento de mis datos/).check();
  await hoja.getByRole("button", { name: /^(Pagar|Guardar)/ }).click();
}

const navegador = await chromium.launch({ headless: !process.env.VER, slowMo: process.env.VER ? 250 : 0 });

try {
  console.log("\n— Preparar el salón por la API");
  const { salonId, salonSlug: slug } = await exigir("/api/auth/registro", {
    metodo: "POST",
    cuerpo: {
      salonNombre: `Prueba F5 ${S}`,
      ciudad: "Rionegro",
      direccion: "Calle 1 # 2-3",
      telefono: "+573001112233",
      nombre: "Dueño F5",
      ...DUENO,
    },
  });

  const pagina = await navegador.newPage();

  console.log("\n— Página pública en Gratis");
  await pagina.goto(`${FRONT}/s/${slug}`);
  await visible(pagina.getByRole("heading", { name: `Prueba F5 ${S}` }));
  revisar(
    (await pagina.getByRole("button", { name: "Preguntar" }).count()) === 0,
    "en Gratis no se muestra el chat con IA",
  );

  console.log("\n— Entrar y ver el plan");
  await pagina.goto(`${FRONT}/entrar`);
  await pagina.fill("#email", DUENO.email);
  await pagina.fill("#password", DUENO.password);
  await pagina.getByRole("button", { name: "Entrar" }).click();
  await pagina.waitForURL(/\/panel\/agenda/);
  await pagina.goto(`${FRONT}/panel/plan`);
  const tuPlan = pagina.getByRole("region", { name: "Tu plan" });
  revisar(await visible(tuPlan.getByText("Gratis", { exact: true })), "el plan actual es Gratis");
  revisar(
    await visible(pagina.getByRole("article", { name: "Plan Solo" }).getByText("$39.900 / mes")),
    "Solo cuesta $39.900 al mes",
  );
  await pagina.getByRole("button", { name: /^Anual/ }).click();
  revisar(
    await visible(pagina.getByRole("article", { name: "Plan Equipo" }).getByText("$799.000 / año")),
    "Equipo anual cuesta $799.000",
  );
  await pagina.getByRole("button", { name: "Mensual" }).click();

  console.log("\n— Prueba gratis");
  await pagina.getByRole("button", { name: "Probar 14 días gratis" }).click();
  revisar(await visible(tuPlan.getByText("Equipo · prueba")), "queda en Equipo · prueba");
  revisar(await visible(tuPlan.getByText(/Te quedan 14 días de prueba/)), "le quedan 14 días");
  revisar(
    (await pagina.getByRole("button", { name: "Probar 14 días gratis" }).count()) === 0,
    "la prueba ya no se ofrece",
  );

  console.log("\n— Contratar Solo con la 4242");
  await pagina.getByRole("article", { name: "Plan Solo" }).getByRole("button", { name: "Contratar" }).click();
  let hoja = pagina.getByRole("dialog", { name: "Contratar Solo" });
  await pagarConTarjeta(hoja, "4242424242424242");
  revisar(await visible(hoja.getByText("¡Pago aprobado!"), ESPERA_PAGO), "el pago se aprueba");
  await hoja.getByRole("button", { name: "Listo" }).click();
  revisar(await visible(tuPlan.getByText("Solo", { exact: true })), "el plan actual es Solo");
  revisar(await visible(tuPlan.getByText(/VISA •••• 4242/)), "guarda el medio de pago");
  const historial = pagina.getByRole("region", { name: "Historial de cobros" });
  revisar(
    await visible(historial.getByText("Suscripción · Solo mensual")),
    "el historial muestra la suscripción",
  );

  console.log("\n— Subir a Equipo con prorrateo");
  await pagina
    .getByRole("article", { name: "Plan Equipo" })
    .getByRole("button", { name: "Cambiar a este plan" })
    .click();
  hoja = pagina.getByRole("dialog", { name: "Cambiar de plan" });
  // Pagó Solo hoy: todo el mes es crédito, así que la diferencia es 79.900 − 39.900
  revisar(
    await visible(hoja.getByText("Hoy pagas $40.000 y pasas a Equipo mensual desde hoy.")),
    "la cotización dice $40.000 hoy",
  );
  await hoja.getByRole("button", { name: "Pagar $40.000 y cambiar" }).click();
  revisar(await visible(hoja.getByText("¡Listo!"), ESPERA_PAGO), "el cambio se paga");
  await hoja.getByRole("button", { name: "Listo" }).click();
  revisar(await visible(tuPlan.getByText("Equipo", { exact: true })), "el plan actual es Equipo");
  revisar(
    await visible(historial.getByText("Cambio de plan · Equipo mensual")),
    "el historial muestra el cambio de plan",
  );

  console.log("\n— Bajar a Solo: se programa");
  await pagina
    .getByRole("article", { name: "Plan Solo" })
    .getByRole("button", { name: "Cambiar a este plan" })
    .click();
  hoja = pagina.getByRole("dialog", { name: "Cambiar de plan" });
  revisar(
    await visible(hoja.getByText(/Hoy no pagas nada; ese día se cobran \$39\.900/)),
    "la cotización dice que hoy no se paga",
  );
  await hoja.getByRole("button", { name: "Programar el cambio" }).click();
  revisar(await visible(hoja.getByText("Cambio programado")), "queda programado");
  await hoja.getByRole("button", { name: "Listo" }).click();
  revisar(await visible(tuPlan.getByText(/pasas a Solo mensual/)), "Tu plan avisa el cambio programado");
  await tuPlan.getByRole("button", { name: "Cancelar el cambio" }).click();
  await pagina
    .getByRole("dialog", { name: "Cancelar el cambio de plan" })
    .getByRole("button", { name: "Cancelar el cambio" })
    .click();
  revisar(
    await tuPlan
      .getByText(/pasas a Solo mensual/)
      .waitFor({ state: "detached", timeout: 10_000 })
      .then(
        () => true,
        () => false,
      ),
    "cancelar el cambio lo quita",
  );

  console.log("\n— Cancelar y reanudar la renovación");
  await tuPlan.getByRole("button", { name: "Cancelar renovación" }).click();
  await pagina
    .getByRole("dialog", { name: "Cancelar renovación" })
    .getByRole("button", { name: "Cancelar renovación" })
    .click();
  revisar(await visible(tuPlan.getByText("No se renueva")), "sin renovación no hay próximo cobro");
  revisar(
    await visible(pagina.getByText("Reanuda la renovación para cambiar de plan")),
    "sin renovación no se puede cambiar de plan",
  );
  await tuPlan.getByRole("button", { name: "Reanudar renovación" }).click();
  await pagina
    .getByRole("dialog", { name: "Reanudar renovación" })
    .getByRole("button", { name: "Reanudar" })
    .click();
  revisar(
    await visible(tuPlan.getByRole("button", { name: "Cancelar renovación" })),
    "la renovación vuelve a estar activa",
  );

  console.log("\n— Pago fallido: aviso en el panel y medio nuevo");
  let conDocker = true;
  try {
    const ayer = new Date(Date.now() - 5 * 36e5 - 864e5).toISOString().slice(0, 10);
    execFileSync("docker", [
      "exec",
      "sillon-postgres",
      "psql",
      "-U",
      "sillon",
      "-d",
      "sillon",
      "-tAc",
      `update salones set vigente_hasta = '${ayer}' where id = ${Number(salonId)}`,
    ]);
  } catch {
    conDocker = false;
    omitir("el bloque de pago fallido necesita Docker con sillon-postgres");
  }
  if (conDocker) {
    await pagina.goto(`${FRONT}/panel/agenda`);
    revisar(
      await visible(pagina.getByText("Tu último pago no pasó.")),
      "el panel muestra el aviso de pago fallido",
    );
    await pagina.getByRole("link", { name: "Actualizar medio de pago" }).click();
    await pagina.waitForURL(/\/panel\/plan/);
    await pagina.getByRole("button", { name: "Actualizar medio de pago" }).click();
    hoja = pagina.getByRole("dialog", { name: "Medio de pago" });
    await pagarConTarjeta(hoja, "4242424242424242");
    revisar(
      await visible(hoja.getByText("¡Pago aprobado!"), ESPERA_PAGO),
      "en gracia, el medio nuevo cobra de inmediato",
    );
    await hoja.getByRole("button", { name: "Listo" }).click();
    revisar(
      await pagina
        .getByText("Tu último pago no pasó.")
        .waitFor({ state: "detached", timeout: 10_000 })
        .then(
          () => true,
          () => false,
        ),
      "el aviso desaparece",
    );
    revisar(
      await visible(historial.getByText("Renovación · Equipo mensual")),
      "el historial muestra la renovación",
    );
  }
} catch (error) {
  fallas++;
  console.error(`\nFALLA inesperada: ${error.message}`);
} finally {
  await navegador.close();
}

console.log(fallas === 0 ? "\nTodo en verde." : `\n${fallas} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
