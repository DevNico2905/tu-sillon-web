import { describe, expect, it } from "vitest";
import type { SolicitudContacto } from "@/api/tipos";
import { haceCuanto, leerContacto, mensajeRespuesta, separarMensajes, separarPorEstado } from "./solicitudes";

/** 4 dic 2026, 10:00 a. m. en Bogotá. */
const AHORA = new Date("2026-12-04T15:00:00Z");

describe("haceCuanto", () => {
  it("minutos y horas del mismo día", () => {
    expect(haceCuanto("2026-12-04T09:59:40", AHORA)).toBe("Hace un momento");
    expect(haceCuanto("2026-12-04T09:48:00.512", AHORA)).toBe("Hace 12 min");
    expect(haceCuanto("2026-12-04T06:30:00", AHORA)).toBe("Hace 3 h");
  });

  it("ayer y días anteriores con la hora", () => {
    expect(haceCuanto("2026-12-03T21:15:00", AHORA)).toBe("Ayer, 9:15 p. m.");
    expect(haceCuanto("2026-12-01T09:05:00", AHORA)).toBe("Mar 1 de dic, 9:05 a. m.");
  });
});

describe("leerContacto", () => {
  it("reconoce celulares colombianos con o sin +57", () => {
    expect(leerContacto(" 310 444 5566 ")).toEqual({
      tipo: "telefono",
      valor: "310 444 5566",
      enviar: "+573104445566",
    });
    expect(leerContacto("+57 300-111-2233")).toMatchObject({ tipo: "telefono", enviar: "+573001112233" });
  });

  it("reconoce correos y deja lo demás como texto", () => {
    expect(leerContacto("ana@correo.co")).toEqual({ tipo: "correo", valor: "ana@correo.co" });
    expect(leerContacto("@ana.barber")).toEqual({ tipo: "otro", valor: "@ana.barber" });
    expect(leerContacto("123")).toEqual({ tipo: "otro", valor: "123" });
  });
});

describe("separarMensajes", () => {
  it("una línea por mensaje, sin vacías", () => {
    expect(separarMensajes("Hola\n\n  ¿Pueden mover mi cita?  \n")).toEqual([
      "Hola",
      "¿Pueden mover mi cita?",
    ]);
  });
});

describe("separarPorEstado", () => {
  it("separa pendientes y atendidas conservando el orden", () => {
    const base = {
      clienteNombre: "A",
      clienteContacto: "1",
      mensajes: "x",
      motivo: "PEDIDO_POR_IA",
      fechaCreacion: "",
    } as const;
    const lista: SolicitudContacto[] = [
      { ...base, id: 3, estado: "PENDIENTE" },
      { ...base, id: 2, estado: "ATENDIDA" },
      { ...base, id: 1, estado: "PENDIENTE" },
    ];
    const { pendientes, atendidas } = separarPorEstado(lista);
    expect(pendientes.map((s) => s.id)).toEqual([3, 1]);
    expect(atendidas.map((s) => s.id)).toEqual([2]);
  });
});

describe("mensajeRespuesta", () => {
  it("usa el primer nombre del cliente", () => {
    expect(mensajeRespuesta("  Ana María Ruiz", "La Navaja")).toBe(
      "Hola Ana, te escribimos de La Navaja por tu mensaje en nuestra página.",
    );
  });
});
