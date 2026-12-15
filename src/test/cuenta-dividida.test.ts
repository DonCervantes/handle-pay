import { describe, expect, it } from "vitest";
import {
  agregarDelCatalogo,
  asignarPersona,
  cambiarCantidad,
  estadoParte,
  masVendidos,
  partesPorProducto,
  repartirIguales,
  resumenCuenta,
  totalRenglones,
  type BorradorCuenta,
  type Renglon,
} from "@/lib/cuenta-dividida";

const renglon = (r: Partial<Renglon>): Renglon => ({
  clave: r.clave ?? Math.random().toString(36),
  productoId: null,
  descripcion: "Algo",
  precio: 10,
  cantidad: 1,
  persona: null,
  ...r,
});

const borrador = (b: Partial<BorradorCuenta>): BorradorCuenta => ({
  nombre: "Mesa 4",
  modo: "iguales",
  renglones: [],
  totalTexto: "",
  personas: 2,
  montosTexto: [],
  ...b,
});

// Mismos casos que supabase/tests/cuenta_dividida.sql.
describe("repartirIguales", () => {
  it("los centavos que sobran van a las primeras personas", () => {
    expect(repartirIguales(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(repartirIguales(201.01, 2)).toEqual([100.51, 100.5]);
  });
  it("sin centavos suficientes no reparte", () => {
    expect(repartirIguales(0.02, 3)).toEqual([]);
  });
  it("la suma siempre es el total", () => {
    const partes = repartirIguales(999.99, 7);
    expect(Math.round(partes.reduce((s, p) => s + p, 0) * 100)).toBe(99999);
  });
});

describe("renglones", () => {
  const taco = { id: "p-taco", nombre: "Taco de pastor", precio: 25 };
  it("suma sin errores de punto flotante", () => {
    expect(totalRenglones([renglon({ precio: 0.1, cantidad: 3 }), renglon({ precio: 0.2 })])).toBe(
      0.5,
    );
  });
  it("el mismo producto para la misma persona suma cantidad", () => {
    let r = agregarDelCatalogo([], taco, null, "a");
    r = agregarDelCatalogo(r, taco, null, "b");
    expect(r).toHaveLength(1);
    expect(r[0]?.cantidad).toBe(2);
  });
  it("el mismo producto para otra persona es otro renglón", () => {
    let r = agregarDelCatalogo([], taco, 1, "a");
    r = agregarDelCatalogo(r, taco, 2, "b");
    expect(r).toHaveLength(2);
  });
  it("cantidad en 0 quita el renglón", () => {
    const r = cambiarCantidad([renglon({ clave: "x" })], "x", -1);
    expect(r).toEqual([]);
  });
  it("por producto: cada persona paga lo suyo", () => {
    const r = [
      renglon({ precio: 25, cantidad: 3, persona: 1 }),
      renglon({ precio: 30, persona: 2 }),
      renglon({ precio: 55.5, persona: 1 }),
    ];
    expect(partesPorProducto(r, 2)).toEqual([130.5, 30]);
    expect(totalRenglones(r)).toBe(160.5);
  });
});

describe("resumenCuenta", () => {
  it("partes iguales con total a mano", () => {
    const r = resumenCuenta(borrador({ totalTexto: "$100", personas: 3 }));
    expect(r.errores).toEqual({});
    expect(r.partes).toEqual([33.34, 33.33, 33.33]);
    expect(r.cuenta).toEqual({ nombre: "Mesa 4", modo: "iguales", total: 100, personas: 3 });
  });

  it("partes iguales con productos: el total sale de la suma", () => {
    const r = resumenCuenta(
      borrador({
        renglones: [renglon({ productoId: "p1", descripcion: "Despensa", precio: 201.01 })],
      }),
    );
    expect(r.total).toBe(201.01);
    expect(r.cuenta?.total).toBeUndefined();
    expect(r.cuenta?.productos).toEqual([
      { producto_id: "p1", descripcion: "Despensa", precio: 201.01, cantidad: 1 },
    ]);
  });

  it("pide nombre, total y personas válidas", () => {
    const r = resumenCuenta(borrador({ nombre: "  ", totalTexto: "", personas: 1 }));
    expect(Object.keys(r.errores).sort()).toEqual(["nombre", "personas", "total"]);
    expect(r.cuenta).toBeNull();
  });

  it("montos libres: muestra lo que falta por repartir", () => {
    const r = resumenCuenta(
      borrador({ modo: "montos", totalTexto: "300", montosTexto: ["100", "50", ""] }),
    );
    expect(r.errores).toEqual({});
    expect(r.partes).toEqual([100, 50]);
    expect(r.sinRepartir).toBe(150);
    expect(r.cuenta).toEqual({ nombre: "Mesa 4", modo: "montos", total: 300, montos: [100, 50] });
  });

  it("montos libres: sin montos todavía también vale", () => {
    const r = resumenCuenta(borrador({ modo: "montos", totalTexto: "300" }));
    expect(r.cuenta).toEqual({ nombre: "Mesa 4", modo: "montos", total: 300 });
    expect(r.sinRepartir).toBe(300);
  });

  it("montos libres: no pueden pasar del total", () => {
    const r = resumenCuenta(
      borrador({ modo: "montos", totalTexto: "100", montosTexto: ["80", "30"] }),
    );
    expect(r.errores.montos).toBeDefined();
  });

  it("por producto: exige productos y su persona", () => {
    expect(resumenCuenta(borrador({ modo: "productos" })).errores.renglones).toBeDefined();
    const sinPersona = resumenCuenta(
      borrador({ modo: "productos", personas: 2, renglones: [renglon({ persona: null })] }),
    );
    expect(sinPersona.errores.renglones).toMatch(/de quién/);
  });

  it("por producto: avisa si una persona se quedó sin nada", () => {
    const r = resumenCuenta(
      borrador({
        modo: "productos",
        personas: 3,
        renglones: [renglon({ persona: 1 }), renglon({ persona: 2 })],
      }),
    );
    expect(r.errores.personas).toMatch(/persona 3/);
  });

  it("por producto: arma lo que recibe el servidor", () => {
    let renglones = [renglon({ clave: "a", descripcion: "Refresco", precio: 30, persona: 1 })];
    renglones = asignarPersona(renglones, "a", 2);
    renglones = [...renglones, renglon({ descripcion: "Gringa", precio: 55.5, persona: 1 })];
    const r = resumenCuenta(borrador({ modo: "productos", personas: 2, renglones }));
    expect(r.partes).toEqual([55.5, 30]);
    expect(r.cuenta?.productos).toEqual([
      { descripcion: "Refresco", precio: 30, cantidad: 1, persona: 2 },
      { descripcion: "Gringa", precio: 55.5, cantidad: 1, persona: 1 },
    ]);
  });

  it("en iguales no manda persona aunque el renglón la tenga", () => {
    const r = resumenCuenta(borrador({ renglones: [renglon({ persona: 1 })] }));
    expect(r.cuenta?.productos?.[0]).not.toHaveProperty("persona");
  });
});

describe("estadoParte", () => {
  it("pagada, en curso o por cobrar", () => {
    expect(estadoParte({ falta: "0.00", cobro_pendiente_id: null })).toBe("pagada");
    expect(estadoParte({ falta: 0, cobro_pendiente_id: "x" })).toBe("pagada");
    expect(estadoParte({ falta: "33.33", cobro_pendiente_id: "x" })).toBe("en_curso");
    expect(estadoParte({ falta: 33.33, cobro_pendiente_id: null })).toBe("por_cobrar");
  });
});

describe("masVendidos", () => {
  it("agrupa por producto y por nombre escrito a mano", () => {
    const r = masVendidos([
      {
        product_id: "p-taco",
        descripcion: "Taco de pastor",
        cantidad: 3,
        precio_unitario: "25.00",
      },
      { product_id: "p-taco", descripcion: "Taco de pastor", cantidad: 2, precio_unitario: 25 },
      { product_id: null, descripcion: "Agua  de horchata", cantidad: 1, precio_unitario: 20 },
      { product_id: null, descripcion: "agua de horchata", cantidad: 2, precio_unitario: 20 },
      { product_id: "p-ref", descripcion: "Refresco", cantidad: 3, precio_unitario: 30 },
    ]);
    expect(r).toEqual([
      { nombre: "Taco de pastor", cantidad: 5, importe: 125 },
      { nombre: "Refresco", cantidad: 3, importe: 90 },
      { nombre: "Agua de horchata", cantidad: 3, importe: 60 },
    ]);
  });
  it("respeta el límite y no truena sin datos", () => {
    expect(masVendidos([])).toEqual([]);
    const muchos = Array.from({ length: 8 }, (_, i) => ({
      product_id: `p${i}`,
      descripcion: `P${i}`,
      cantidad: i + 1,
      precio_unitario: 1,
    }));
    expect(masVendidos(muchos, 3).map((p) => p.nombre)).toEqual(["P7", "P6", "P5"]);
  });
});
