import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { exigirRol } from "./autorizacion";
import { ROLES_CAJA } from "./roles";
import { MAX_PERSONAS, MAX_RENGLONES, NOMBRE_CUENTA_MAX } from "./cuenta-dividida";
import { MONTO_MAXIMO } from "./codi";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

const pesos = z
  .number()
  .positive()
  .max(MONTO_MAXIMO)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, "Máximo dos decimales.");

const esquemaCuenta = z.object({
  nombre: z.string().trim().min(1).max(NOMBRE_CUENTA_MAX),
  modo: z.enum(["iguales", "montos", "productos"]),
  total: pesos.optional(),
  personas: z.number().int().min(1).max(MAX_PERSONAS).optional(),
  montos: z.array(pesos).max(MAX_PERSONAS).optional(),
  productos: z
    .array(
      z.object({
        producto_id: z.string().uuid().optional(),
        descripcion: z.string().trim().min(1).max(80),
        precio: pesos,
        cantidad: z.number().int().min(1).max(999),
        persona: z.number().int().min(1).max(MAX_PERSONAS).optional(),
      }),
    )
    .min(1)
    .max(MAX_RENGLONES)
    .optional(),
});

/** Errores de crear_cuenta_dividida que se pueden mostrar tal cual (check_violation). */
const ERROR_DE_REGLA = "23514";

/**
 * HND-122: crea una cuenta dividida desde la caja. La base reparte las partes y
 * valida todo (crear_cuenta_dividida, solo service_role); aquí se verifica el rol,
 * que el negocio pueda cobrar y se fijan org, negocio y cajero desde la sesión.
 */
export const crearCuentaDividida = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => esquemaCuenta.parse(d))
  .handler(async ({ data, context }) => {
    const perfil = await exigirRol(
      context.supabase,
      context.userId,
      ROLES_CAJA,
      "No tienes permiso para cobrar.",
    );
    // RLS: solo el negocio de su organización.
    const { data: negocio } = await context.supabase
      .from("businesses")
      .select("id, estado_kyb, activo")
      .maybeSingle();
    if (!negocio || negocio.estado_kyb !== "aprobado" || !negocio.activo) {
      throw new Error("Tu negocio aún no está habilitado para cobrar.");
    }

    const db = await admin();
    const { data: cuentaId, error } = await db.rpc("crear_cuenta_dividida", {
      _org_id: perfil.org_id!,
      _business_id: negocio.id,
      _cajero_id: context.userId,
      _nombre: data.nombre,
      _modo: data.modo,
      // Solo lo que aplica a cada modo (exactOptionalPropertyTypes: sin undefined).
      ...(data.total != null ? { _total: data.total } : {}),
      ...(data.modo !== "montos" && data.personas != null ? { _personas: data.personas } : {}),
      ...(data.modo === "montos" && data.montos?.length ? { _montos: data.montos } : {}),
      ...(data.productos ? { _productos: data.productos } : {}),
    });
    if (error || !cuentaId) {
      console.error("crear_cuenta_dividida", error);
      throw new Error(
        error?.code === ERROR_DE_REGLA
          ? error.message
          : "No pudimos crear la cuenta. Intenta de nuevo.",
      );
    }
    return { cuentaId };
  });

/**
 * HND-123: en una cuenta por montos libres, agrega a una persona con lo que pone.
 * La base no deja repartir más que el total (agregar_parte_cuenta, solo service_role).
 */
export const agregarParteCuenta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ cuentaId: z.string().uuid(), monto: pesos }).parse(d))
  .handler(async ({ data, context }) => {
    const perfil = await exigirRol(
      context.supabase,
      context.userId,
      ROLES_CAJA,
      "No tienes permiso para cobrar.",
    );
    const db = await admin();
    const { data: parteId, error } = await db.rpc("agregar_parte_cuenta", {
      _org_id: perfil.org_id!,
      _bill_id: data.cuentaId,
      _monto: data.monto,
    });
    if (error || !parteId) {
      console.error("agregar_parte_cuenta", error);
      throw new Error(
        error?.code === ERROR_DE_REGLA ? error.message : "No pudimos agregar a la persona.",
      );
    }
    return { parteId };
  });
