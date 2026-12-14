/**
 * Catálogo de productos del negocio (HND-121). Funciones puras, seguras para el
 * navegador. La base repite las reglas (products: precio > 0, nombre de 1 a 80
 * caracteres y sin repetir en el negocio); aquí se validan antes de guardar.
 */

export const NOMBRE_MAX = 80;
export const PRECIO_MAX = 1_000_000;

/** Nombre como se guarda: sin espacios de más. */
export const limpiarNombre = (nombre: string) => nombre.trim().replace(/\s+/g, " ");

/** Llave para comparar nombres: igual que el índice único de la base (lower + trim). */
export const llaveNombre = (nombre: string) => limpiarNombre(nombre).toLocaleLowerCase("es-MX");

/** "$1,234.50" o "25" → 1234.5; vacío → null; lo que no es número → NaN. */
export function leerPrecio(texto: string): number | null {
  const limpio = texto.replace(/[$,\s]/g, "");
  if (!limpio) return null;
  return /^\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : Number.NaN;
}

export type ErroresProducto = { nombre?: string; precio?: string };

/**
 * Errores del formulario de producto. `otrosNombres` son los nombres que ya tiene
 * el negocio, sin el del producto que se edita.
 */
export function erroresProducto(
  campos: { nombre: string; precio: string },
  otrosNombres: readonly string[],
): ErroresProducto {
  const e: ErroresProducto = {};
  const nombre = limpiarNombre(campos.nombre);
  if (!nombre) e.nombre = "Escribe el nombre del producto.";
  else if (nombre.length > NOMBRE_MAX) e.nombre = `Máximo ${NOMBRE_MAX} caracteres.`;
  else if (otrosNombres.some((n) => llaveNombre(n) === llaveNombre(nombre)))
    e.nombre = "Ya tienes un producto con ese nombre.";

  const precio = leerPrecio(campos.precio);
  if (precio == null) e.precio = "Escribe el precio.";
  else if (Number.isNaN(precio)) e.precio = "Escribe solo números, por ejemplo 25 o 25.50.";
  else if (!(precio > 0)) e.precio = "El precio debe ser mayor a $0.";
  else if (precio > PRECIO_MAX) e.precio = "El precio es demasiado alto.";
  // Por texto, no con aritmética: 1.15 * 100 da 114.99999999999999.
  else if (/\.\d{3,}$/.test(campos.precio.replace(/[$,\s]/g, "")))
    e.precio = "Usa máximo dos decimales.";
  return e;
}

/** Orden del catálogo: activos primero y luego por nombre. */
export function ordenarCatalogo<T extends { nombre: string; activo: boolean }>(
  productos: readonly T[],
): T[] {
  return [...productos].sort(
    (a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre, "es-MX"),
  );
}
