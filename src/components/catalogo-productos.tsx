import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Loader2, Package, Pencil, Plus, Trash2, X, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatMXN } from "@/lib/format";
import { erroresProducto, leerPrecio, limpiarNombre, type ErroresProducto } from "@/lib/productos";
import { catalogoKey, catalogoQuery, type Producto } from "@/lib/catalogo-data";

/** Mensaje para el dueño según el error de la base. */
function mensajeError(error: { code?: string }) {
  if (error.code === "23505") return "Ya tienes un producto con ese nombre.";
  return "No pudimos guardar el producto. Intenta de nuevo.";
}

/**
 * HND-121: catálogo de productos del negocio. Va fuera del expediente KYB para
 * poder cambiar precios en cualquier momento. Escribe directo en products con el
 * cliente del navegador (RLS: owner/admin de su org).
 */
export function CatalogoProductos({ businessId, orgId }: { businessId: string; orgId: string }) {
  const qc = useQueryClient();
  const q = useQuery(catalogoQuery(businessId));
  const productos = q.data ?? [];
  const [nuevo, setNuevo] = useState({ nombre: "", precio: "" });
  const [errores, setErrores] = useState<ErroresProducto>({});
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<Producto | null>(null);

  const refrescar = () => qc.invalidateQueries({ queryKey: catalogoKey(businessId) });

  async function agregar(e: FormEvent) {
    e.preventDefault();
    const encontrados = erroresProducto(
      nuevo,
      productos.map((p) => p.nombre),
    );
    setErrores(encontrados);
    if (Object.keys(encontrados).length) return;
    setGuardando(true);
    const { error } = await supabase.from("products").insert({
      business_id: businessId,
      org_id: orgId,
      nombre: limpiarNombre(nuevo.nombre),
      precio: leerPrecio(nuevo.precio)!,
    });
    setGuardando(false);
    if (error) {
      console.error("products", error);
      toast.error(mensajeError(error));
      return;
    }
    toast.success("Producto agregado");
    setNuevo({ nombre: "", precio: "" });
    await refrescar();
  }

  async function cambiarActivo(p: Producto, activo: boolean) {
    const { error } = await supabase.from("products").update({ activo }).eq("id", p.id);
    if (error) {
      console.error("products", error);
      toast.error("No pudimos cambiar el producto. Intenta de nuevo.");
      return;
    }
    await refrescar();
  }

  async function confirmarBorrado() {
    if (!borrar) return;
    const { error } = await supabase.from("products").delete().eq("id", borrar.id);
    setBorrar(null);
    if (error) {
      console.error("products", error);
      toast.error("No pudimos borrar el producto. Intenta de nuevo.");
      return;
    }
    toast.success("Producto borrado");
    await refrescar();
  }

  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Package className="size-4" /> Productos
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Tu caja los usa para armar cuentas y dividirlas por producto. Cambia precios cuando
          quieras: las cuentas que ya se cobraron no cambian. Si algo no está en la lista, la caja
          lo puede escribir en el momento.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* flex-wrap y no grid por viewport: la tarjeta es angosta junto a la columna lateral. */}
        <form onSubmit={agregar} className="flex flex-wrap items-start gap-3">
          <div className="min-w-[12rem] flex-1">
            <label htmlFor="producto-nombre" className="sr-only">
              Nombre del producto
            </label>
            <Input
              id="producto-nombre"
              placeholder="Ej.: Taco de pastor"
              value={nuevo.nombre}
              maxLength={80}
              onChange={(e) => {
                setNuevo((n) => ({ ...n, nombre: e.target.value }));
                setErrores(({ nombre: _n, ...resto }) => resto);
              }}
              aria-invalid={!!errores.nombre}
            />
            {errores.nombre && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {errores.nombre}
              </p>
            )}
          </div>
          <div className="w-32">
            <label htmlFor="producto-precio" className="sr-only">
              Precio
            </label>
            <Input
              id="producto-precio"
              placeholder="Precio"
              inputMode="decimal"
              value={nuevo.precio}
              onChange={(e) => {
                setNuevo((n) => ({ ...n, precio: e.target.value }));
                setErrores(({ precio: _p, ...resto }) => resto);
              }}
              aria-invalid={!!errores.precio}
            />
            {errores.precio && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                {errores.precio}
              </p>
            )}
          </div>
          <Button disabled={guardando}>
            {guardando ? <Loader2 className="animate-spin" /> : <Plus />} Agregar
          </Button>
        </form>

        {q.isPending ? (
          <p className="text-sm text-muted-foreground">Cargando productos…</p>
        ) : q.error ? (
          <p className="text-sm text-destructive">
            No pudimos cargar tus productos. Recarga la página.
          </p>
        ) : productos.length === 0 ? (
          <p className="rounded-md bg-muted/50 px-3 py-6 text-center text-sm text-muted-foreground">
            Aún no tienes productos. Agrega los que más vendes para cobrar más rápido.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {productos.map((p) =>
              editando === p.id ? (
                <FilaEdicion
                  key={p.id}
                  producto={p}
                  otrosNombres={productos.filter((o) => o.id !== p.id).map((o) => o.nombre)}
                  onListo={async () => {
                    setEditando(null);
                    await refrescar();
                  }}
                  onCancelar={() => setEditando(null)}
                />
              ) : (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <div className={`min-w-0 flex-1 ${p.activo ? "" : "text-muted-foreground"}`}>
                    <p className="truncate text-sm font-medium">{p.nombre}</p>
                    <p className="text-xs">
                      {formatMXN(p.precio)}
                      {!p.activo && " · oculto en la caja"}
                    </p>
                  </div>
                  <Switch
                    checked={p.activo}
                    onCheckedChange={(v) => cambiarActivo(p, v)}
                    aria-label={p.activo ? `Ocultar ${p.nombre} en la caja` : `Mostrar ${p.nombre}`}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setEditando(p.id)}
                    aria-label={`Editar ${p.nombre}`}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setBorrar(p)}
                    aria-label={`Borrar ${p.nombre}`}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ),
            )}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={!!borrar} onOpenChange={(abierto) => !abierto && setBorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar “{borrar?.nombre}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Ya no aparecerá en la caja. Las cuentas que ya se cobraron no cambian. Si solo quieres
              dejar de venderlo por un tiempo, mejor apágalo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarBorrado}>Borrar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function FilaEdicion({
  producto,
  otrosNombres,
  onListo,
  onCancelar,
}: {
  producto: Producto;
  otrosNombres: string[];
  onListo: () => Promise<void>;
  onCancelar: () => void;
}) {
  const [campos, setCampos] = useState({
    nombre: producto.nombre,
    precio: String(producto.precio),
  });
  const [errores, setErrores] = useState<ErroresProducto>({});
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const encontrados = erroresProducto(campos, otrosNombres);
    setErrores(encontrados);
    if (Object.keys(encontrados).length) return;
    setGuardando(true);
    const { error } = await supabase
      .from("products")
      .update({ nombre: limpiarNombre(campos.nombre), precio: leerPrecio(campos.precio)! })
      .eq("id", producto.id);
    setGuardando(false);
    if (error) {
      console.error("products", error);
      toast.error(mensajeError(error));
      return;
    }
    toast.success("Producto actualizado");
    await onListo();
  }

  return (
    <li className="px-3 py-2">
      <form onSubmit={guardar} className="flex flex-wrap items-start gap-2">
        <div className="min-w-[10rem] flex-1">
          <Input
            aria-label="Nombre del producto"
            value={campos.nombre}
            maxLength={80}
            autoFocus
            onChange={(e) => setCampos((c) => ({ ...c, nombre: e.target.value }))}
            aria-invalid={!!errores.nombre}
          />
          {errores.nombre && (
            <p className="mt-1 text-xs text-destructive" role="alert">
              {errores.nombre}
            </p>
          )}
        </div>
        <div className="w-28">
          <Input
            aria-label="Precio"
            inputMode="decimal"
            value={campos.precio}
            onChange={(e) => setCampos((c) => ({ ...c, precio: e.target.value }))}
            aria-invalid={!!errores.precio}
          />
          {errores.precio && (
            <p className="mt-1 text-xs text-destructive" role="alert">
              {errores.precio}
            </p>
          )}
        </div>
        <Button size="icon" disabled={guardando} aria-label="Guardar cambios">
          {guardando ? <Loader2 className="animate-spin" /> : <Check />}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          onClick={onCancelar}
          aria-label="Cancelar edición"
        >
          <X />
        </Button>
      </form>
    </li>
  );
}
