import { describe, expect, it } from "vitest";
import type { Cotizacion, Salon } from "@/api/tipos";
import {
  accionDePlan,
  descripcionNequi,
  diasRestantes,
  esquemaNequi,
  esquemaTarjeta,
  etiquetaPlan,
  finDeGracia,
  formatoNumeroTarjeta,
  formatoVencimiento,
  luhnValido,
  textoCotizacion,
  textoPrecio,
  vencimientoValido,
} from "./plan";

const HOY = "2026-12-05";

function salon(cambios: Partial<Salon> = {}): Salon {
  return {
    id: 1,
    nombre: "La Navaja",
    slug: "la-navaja",
    ciudad: "Rionegro",
    direccion: "Calle 1",
    telefono: "3001234567",
    plan: "GRATIS",
    creditosIa: 0,
    configuracion: {
      horaApertura: "09:00:00",
      horaCierre: "19:00:00",
      abreDomingos: false,
      intervaloMinutos: 30,
    },
    fechaCreacion: "2026-11-01T10:00:00",
    periodo: null,
    vigenteHasta: null,
    enPrueba: false,
    pruebaUsada: false,
    renovacionAutomatica: false,
    medioPago: null,
    enGracia: false,
    proximoCobro: null,
    planSiguiente: null,
    periodoSiguiente: null,
    ...cambios,
  };
}

const soloPagado = (cambios: Partial<Salon> = {}) =>
  salon({
    plan: "SOLO",
    periodo: "MENSUAL",
    vigenteHasta: "2026-12-20",
    renovacionAutomatica: true,
    ...cambios,
  });

describe("etiquetas", () => {
  it("nombra el plan y marca la prueba", () => {
    expect(etiquetaPlan({ plan: "GRATIS", enPrueba: false })).toBe("Gratis");
    expect(etiquetaPlan({ plan: "EQUIPO", enPrueba: true })).toBe("Equipo · prueba");
  });

  it("precio por mes o por año", () => {
    expect(textoPrecio(39900, "MENSUAL")).toBe("$39.900 / mes");
    expect(textoPrecio(799000, "ANUAL")).toBe("$799.000 / año");
  });
});

describe("fechas", () => {
  it("cuenta los días que quedan con hoy incluido", () => {
    expect(diasRestantes("2026-12-18", HOY)).toBe(14);
    expect(diasRestantes(HOY, HOY)).toBe(1);
    expect(diasRestantes("2026-12-01", HOY)).toBe(0);
  });

  it("la gracia termina 7 días después del último día pagado", () => {
    expect(finDeGracia("2026-12-30")).toBe("2027-01-06");
  });
});

describe("accionDePlan", () => {
  it("desde Gratis o en prueba se contrata", () => {
    expect(accionDePlan(salon(), "SOLO", "MENSUAL", HOY)).toEqual({ tipo: "contratar" });
    expect(accionDePlan(salon(), "GRATIS", "MENSUAL", HOY)).toEqual({ tipo: "actual" });
    const prueba = salon({ plan: "EQUIPO", periodo: "MENSUAL", vigenteHasta: "2026-12-18", enPrueba: true });
    expect(accionDePlan(prueba, "EQUIPO", "MENSUAL", HOY)).toEqual({ tipo: "contratar" });
  });

  it("con un plan pagado se cambia, y el plan actual se marca", () => {
    expect(accionDePlan(soloPagado(), "SOLO", "MENSUAL", HOY)).toEqual({ tipo: "actual" });
    expect(accionDePlan(soloPagado(), "SOLO", "ANUAL", HOY)).toEqual({ tipo: "cambiar" });
    expect(accionDePlan(soloPagado(), "EQUIPO", "MENSUAL", HOY)).toEqual({ tipo: "cambiar" });
    expect(accionDePlan(soloPagado(), "GRATIS", "MENSUAL", HOY)).toEqual({ tipo: "ninguna" });
  });

  it("en gracia o sin renovación, primero hay que resolver eso", () => {
    expect(accionDePlan(soloPagado({ vigenteHasta: "2026-12-03" }), "EQUIPO", "MENSUAL", HOY).tipo).toBe(
      "bloqueado",
    );
    expect(accionDePlan(soloPagado({ renovacionAutomatica: false }), "EQUIPO", "MENSUAL", HOY).tipo).toBe(
      "bloqueado",
    );
  });
});

describe("textoCotizacion", () => {
  const base: Cotizacion = {
    resultado: "INMEDIATO",
    plan: "EQUIPO",
    periodo: "MENSUAL",
    precio: 79900,
    credito: 19950,
    monto: 59950,
    aplicaDesde: HOY,
  };

  it("subida: cuánto se paga hoy", () => {
    expect(textoCotizacion(base)).toBe("Hoy pagas $59.950 y pasas a Equipo mensual desde hoy.");
  });

  it("bajada: desde cuándo y cuánto se cobrará", () => {
    expect(
      textoCotizacion({
        ...base,
        resultado: "PROGRAMADO",
        plan: "SOLO",
        precio: 39900,
        credito: 0,
        monto: 0,
        aplicaDesde: "2027-01-04",
      }),
    ).toBe("Pasas a Solo mensual el lunes 4 de enero. Hoy no pagas nada; ese día se cobran $39.900.");
  });
});

describe("tarjeta", () => {
  it("valida con Luhn", () => {
    expect(luhnValido("4242 4242 4242 4242")).toBe(true);
    expect(luhnValido("4111111111111111")).toBe(true);
    expect(luhnValido("4242424242424241")).toBe(false);
    expect(luhnValido("4242")).toBe(false);
  });

  it("formatea mientras se escribe", () => {
    expect(formatoNumeroTarjeta("42424242424242424")).toBe("4242 4242 4242 4242 4");
    expect(formatoVencimiento("1230")).toBe("12/30");
    expect(formatoVencimiento("1")).toBe("1");
  });

  it("el vencimiento sirve hasta el mes en curso", () => {
    expect(vencimientoValido("12/26", HOY)).toBe(true);
    expect(vencimientoValido("11/26", HOY)).toBe(false);
    expect(vencimientoValido("13/30", HOY)).toBe(false);
    expect(vencimientoValido("1230", HOY)).toBe(false);
  });

  it("exige las dos aceptaciones de Wompi", () => {
    const datos = { numero: "4242424242424242", vencimiento: "12/30", cvc: "123", titular: "Prueba Sillon" };
    expect(esquemaTarjeta(HOY).safeParse({ ...datos, terminos: true, datos: true }).success).toBe(true);
    const sinDatos = esquemaTarjeta(HOY).safeParse({ ...datos, terminos: true, datos: false });
    expect(sinDatos.success).toBe(false);
  });
});

describe("nequi", () => {
  it("acepta un celular colombiano con o sin espacios", () => {
    expect(esquemaNequi.safeParse({ celular: "399 111 1111", terminos: true, datos: true }).success).toBe(
      true,
    );
    expect(esquemaNequi.safeParse({ celular: "1234567890", terminos: true, datos: true }).success).toBe(
      false,
    );
    expect(descripcionNequi("399 111 1111")).toBe("Nequi •••• 1111");
  });
});
