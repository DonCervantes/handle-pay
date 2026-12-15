/**
 * Cuenta dividida (Fase 7): armar la cuenta en la caja y calcular cuánto paga cada
 * persona. Funciones puras, seguras para el navegador. La fuente de verdad es
 * crear_cuenta_dividida() en la base; aquí se repiten sus reglas para mostrar la
 * vista previa y validar antes de enviar. Todo se calcula en centavos.
 */
import { leerMonto, MONTO_MAXIMO } from "@/lib/codi";

export type ModoDivision = "iguales" | "montos" | "productos";

export const MODOS: Record<ModoDivision, { nombre: string; ayuda: string }> = {
  iguales: { nombre: "Partes iguales", ayuda: "El total entre el número de personas." },
  montos: { nombre: "Montos libres", ayuda: "Cada quien dice cuánto pone." },
  productos: { nombre: "Por producto", ayuda: "Cada quien paga lo que consumió." },
};

export const MAX_PERSONAS = 50;
export const MAX_RENGLONES = 200;
export const NOMBRE_CUENTA_MAX = 60;

export type Renglon = {
  /** Identificador local del renglón en la pantalla. */
  clave: string;
  /** Producto del catálogo, o null si la caja lo escribió en el momento. */
  productoId: string | null;
  descripcion: string;
  precio: number;
  cantidad: number;
  /** Solo en modo por producto: de qué persona es (1, 2, …). */
  persona: number | null;
};

const centavos = (pesos: number) => Math.round(pesos * 100);
const pesos = (c: number) => c / 100;

/** Total de los renglones en pesos. */
export function totalRenglones(renglones: readonly Renglon[]) {
  return pesos(renglones.reduce((s, r) => s + centavos(r.precio) * r.cantidad, 0));
}

/**
 * Reparte el total en partes iguales. Los centavos que sobran van a las primeras
 * personas (igual que la base): $100 entre 3 = 33.34, 33.33, 33.33.
 */
export function repartirIguales(total: number, personas: number): number[] {
  const c = centavos(total);
  if (personas < 1 || c < personas) return [];
  const base = Math.floor(c / personas);
  const sobra = c % personas;
  return Array.from({ length: personas }, (_, i) => pesos(base + (i < sobra ? 1 : 0)));
}

/** Lo que paga cada persona en modo por producto (índice 0 = Persona 1). */
export function partesPorProducto(renglones: readonly Renglon[], personas: number): number[] {
  const partes = Array.from({ length: personas }, () => 0);
  for (const r of renglones) {
    if (r.persona != null && r.persona >= 1 && r.persona <= personas) {
      partes[r.persona - 1] = (partes[r.persona - 1] ?? 0) + centavos(r.precio) * r.cantidad;
    }
  }
  return partes.map(pesos);
}

/**
 * Agrega un producto del catálogo. Si ya está para la misma persona, suma uno a la
 * cantidad en lugar de repetir el renglón.
 */
export function agregarDelCatalogo(
  renglones: readonly Renglon[],
  producto: { id: string; nombre: string; precio: number },
  persona: number | null,
  clave: string,
): Renglon[] {
  const igual = renglones.find((r) => r.productoId === producto.id && r.persona === persona);
  if (igual) return cambiarCantidad(renglones, igual.clave, 1);
  return [
    ...renglones,
    {
      clave,
      productoId: producto.id,
      descripcion: producto.nombre,
      precio: producto.precio,
      cantidad: 1,
      persona,
    },
  ];
}

/** Suma o resta a la cantidad; con 0 el renglón se quita. Máximo 999. */
export function cambiarCantidad(renglones: readonly Renglon[], clave: string, delta: number) {
  return renglones
    .map((r) => (r.clave === clave ? { ...r, cantidad: Math.min(999, r.cantidad + delta) } : r))
    .filter((r) => r.cantidad > 0);
}

/** Cambia de persona un renglón (modo por producto). */
export function asignarPersona(renglones: readonly Renglon[], clave: string, persona: number) {
  return renglones.map((r) => (r.clave === clave ? { ...r, persona } : r));
}

export type BorradorCuenta = {
  nombre: string;
  modo: ModoDivision;
  renglones: readonly Renglon[];
  /** Total escrito a mano; solo cuenta si no hay renglones (iguales y montos). */
  totalTexto: string;
  /** Personas en partes iguales y por producto. */
  personas: number;
  /** Montos libres que ya se conocen (pueden agregarse más después). */
  montosTexto: readonly string[];
};

export type CampoCuenta = "nombre" | "total" | "personas" | "renglones" | "montos";

/** Lo que recibe la función de servidor crearCuentaDividida. */
export type CuentaParaCrear = {
  nombre: string;
  modo: ModoDivision;
  total?: number;
  personas?: number;
  montos?: number[];
  productos?: {
    producto_id?: string;
    descripcion: string;
    precio: number;
    cantidad: number;
    persona?: number;
  }[];
};

export type ResumenCuenta = {
  total: number | null;
  /** Lo que paga cada persona según lo capturado hasta ahora. */
  partes: number[];
  /** Montos libres: lo que falta por repartir entre más personas. */
  sinRepartir: number;
  errores: Partial<Record<CampoCuenta, string>>;
  /** Listo para enviar al servidor (null si hay errores). */
  cuenta: CuentaParaCrear | null;
};

/** Calcula la vista previa de la cuenta y la valida con las mismas reglas que la base. */
export function resumenCuenta(b: BorradorCuenta): ResumenCuenta {
  const errores: ResumenCuenta["errores"] = {};
  const nombre = b.nombre.trim().replace(/\s+/g, " ");
  if (!nombre) errores.nombre = "Ponle nombre a la cuenta, por ejemplo “Mesa 4”.";
  else if (nombre.length > NOMBRE_CUENTA_MAX)
    errores.nombre = `Máximo ${NOMBRE_CUENTA_MAX} caracteres.`;

  if (b.renglones.length > MAX_RENGLONES)
    errores.renglones = `Máximo ${MAX_RENGLONES} productos por cuenta.`;

  // Total: la suma de los renglones o, si no hay, lo escrito a mano.
  let total: number | null = null;
  if (b.renglones.length) total = totalRenglones(b.renglones);
  else if (b.modo === "productos")
    errores.renglones = "Agrega los productos de la cuenta para dividir por producto.";
  else if (!b.totalTexto.trim()) errores.total = "Escribe el total o agrega productos.";
  else {
    total = leerMonto(b.totalTexto);
    if (total == null) errores.total = "Escribe un total válido, por ejemplo 350 o 350.50.";
  }
  if (total != null && total > MONTO_MAXIMO) {
    errores.total = "El total es demasiado alto.";
    total = null;
  }

  let partes: number[] = [];
  let sinRepartir = 0;
  const cuenta: CuentaParaCrear = { nombre, modo: b.modo };
  if (b.renglones.length) {
    cuenta.productos = b.renglones.map((r) => ({
      ...(r.productoId ? { producto_id: r.productoId } : {}),
      descripcion: r.descripcion,
      precio: r.precio,
      cantidad: r.cantidad,
      ...(b.modo === "productos" && r.persona != null ? { persona: r.persona } : {}),
    }));
  } else if (total != null) {
    cuenta.total = total;
  }

  if (b.modo === "iguales") {
    if (!Number.isInteger(b.personas) || b.personas < 2 || b.personas > MAX_PERSONAS)
      errores.personas = `Divide entre 2 y ${MAX_PERSONAS} personas.`;
    else if (total != null) {
      partes = repartirIguales(total, b.personas);
      if (!partes.length) errores.total = `El total es muy chico para ${b.personas} personas.`;
    }
    cuenta.personas = b.personas;
  } else if (b.modo === "productos") {
    if (!Number.isInteger(b.personas) || b.personas < 1 || b.personas > MAX_PERSONAS)
      errores.personas = `Entre 1 y ${MAX_PERSONAS} personas.`;
    else if (b.renglones.length) {
      if (b.renglones.some((r) => r.persona == null || r.persona < 1 || r.persona > b.personas))
        errores.renglones = "Elige de quién es cada producto.";
      else {
        partes = partesPorProducto(b.renglones, b.personas);
        const vacia = partes.findIndex((p) => p === 0);
        if (vacia >= 0)
          errores.personas = `La persona ${vacia + 1} no tiene productos: quítala o asígnale algo.`;
      }
    }
  } else {
    const montos = b.montosTexto.filter((t) => t.trim());
    const leidos = montos.map(leerMonto);
    if (leidos.some((m) => m == null))
      errores.montos = "Revisa los montos: escribe cantidades válidas.";
    else if (leidos.length > MAX_PERSONAS) errores.montos = `Máximo ${MAX_PERSONAS} personas.`;
    else {
      partes = leidos as number[];
      if (total != null) {
        const resta = centavos(total) - partes.reduce((s, m) => s + centavos(m), 0);
        if (resta < 0) errores.montos = "Los montos suman más que el total.";
        else sinRepartir = pesos(resta);
      }
      if (partes.length) cuenta.montos = partes;
    }
  }

  return {
    total,
    partes,
    sinRepartir,
    errores,
    cuenta: Object.keys(errores).length ? null : cuenta,
  };
}

export type EstadoParte = "pagada" | "en_curso" | "por_cobrar";

/** Estado de una persona en la cuenta abierta (vista split_bill_parts_resumen). */
export function estadoParte(p: {
  falta: number | string | null;
  cobro_pendiente_id: string | null;
}): EstadoParte {
  if (!(Number(p.falta) > 0)) return "pagada";
  return p.cobro_pendiente_id ? "en_curso" : "por_cobrar";
}

export type ProductoVendido = { nombre: string; cantidad: number; importe: number };

/**
 * Lo más vendido a partir de los renglones de cuentas pagadas. Agrupa por producto del
 * catálogo y, si se escribió a mano, por nombre (sin mayúsculas ni espacios de más).
 * Ordena por cantidad y luego por importe.
 */
export function masVendidos(
  renglones: readonly {
    product_id: string | null;
    descripcion: string;
    cantidad: number;
    precio_unitario: number | string;
  }[],
  limite = 5,
): ProductoVendido[] {
  const grupos = new Map<string, { nombre: string; cantidad: number; centavos: number }>();
  for (const r of renglones) {
    const nombre = r.descripcion.trim().replace(/\s+/g, " ");
    const clave = r.product_id ?? `libre:${nombre.toLocaleLowerCase("es-MX")}`;
    const g = grupos.get(clave) ?? { nombre, cantidad: 0, centavos: 0 };
    g.cantidad += r.cantidad;
    g.centavos += Math.round(Number(r.precio_unitario) * 100) * r.cantidad;
    grupos.set(clave, g);
  }
  return [...grupos.values()]
    .sort((a, b) => b.cantidad - a.cantidad || b.centavos - a.centavos)
    .slice(0, limite)
    .map((g) => ({ nombre: g.nombre, cantidad: g.cantidad, importe: g.centavos / 100 }));
}
