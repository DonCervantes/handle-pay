import { describe, expect, it } from "vitest";
import {
  erroresProducto,
  leerPrecio,
  limpiarNombre,
  llaveNombre,
  ordenarCatalogo,
} from "@/lib/productos";

describe("leerPrecio", () => {
  it("acepta números con signo de pesos, comas y espacios", () => {
    expect(leerPrecio("25")).toBe(25);
    expect(leerPrecio("$1,234.50")).toBe(1234.5);
    expect(leerPrecio(" 30 ")).toBe(30);
  });
  it("vacío es null y lo demás NaN", () => {
    expect(leerPrecio("")).toBeNull();
    expect(leerPrecio("  ")).toBeNull();
    expect(leerPrecio("abc")).toBeNaN();
    expect(leerPrecio("-5")).toBeNaN();
    expect(leerPrecio("1.2.3")).toBeNaN();
  });
});

describe("nombres", () => {
  it("limpia espacios de más", () => {
    expect(limpiarNombre("  Taco   de pastor ")).toBe("Taco de pastor");
  });
  it("compara sin mayúsculas ni espacios, como la base", () => {
    expect(llaveNombre(" TACO de  Pastor")).toBe(llaveNombre("taco de pastor"));
  });
});

describe("erroresProducto", () => {
  const otros = ["Refresco", "Taco de pastor"];
  it("acepta un producto válido", () => {
    expect(erroresProducto({ nombre: "Gringa", precio: "55.50" }, otros)).toEqual({});
  });
  it("pide nombre y precio", () => {
    const e = erroresProducto({ nombre: "  ", precio: "" }, otros);
    expect(e.nombre).toBeDefined();
    expect(e.precio).toBeDefined();
  });
  it("rechaza nombres repetidos sin importar mayúsculas", () => {
    expect(erroresProducto({ nombre: " taco DE pastor", precio: "20" }, otros).nombre).toMatch(
      /Ya tienes/,
    );
  });
  it("al editar, el propio nombre no cuenta como repetido", () => {
    expect(erroresProducto({ nombre: "Refresco", precio: "32" }, ["Taco de pastor"])).toEqual({});
  });
  it("valida el precio", () => {
    expect(erroresProducto({ nombre: "A", precio: "0" }, []).precio).toBeDefined();
    expect(erroresProducto({ nombre: "A", precio: "12.345" }, []).precio).toMatch(/dos decimales/);
    expect(erroresProducto({ nombre: "A", precio: "2000000" }, []).precio).toBeDefined();
    expect(erroresProducto({ nombre: "A", precio: "doce" }, []).precio).toMatch(/solo números/);
    expect(erroresProducto({ nombre: "A", precio: "0.1" }, [])).toEqual({});
    expect(erroresProducto({ nombre: "A", precio: "1.15" }, [])).toEqual({});
  });
  it("limita el nombre a 80 caracteres", () => {
    expect(erroresProducto({ nombre: "x".repeat(81), precio: "1" }, []).nombre).toBeDefined();
  });
});

describe("ordenarCatalogo", () => {
  it("activos primero y luego por nombre", () => {
    const lista = [
      { nombre: "Tamal", activo: false },
      { nombre: "Refresco", activo: true },
      { nombre: "Agua", activo: true },
    ];
    expect(ordenarCatalogo(lista).map((p) => p.nombre)).toEqual(["Agua", "Refresco", "Tamal"]);
  });
});
