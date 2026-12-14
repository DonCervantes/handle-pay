import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Minus, Plus, Trash2, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { catalogoCajaQuery } from "@/lib/catalogo-data";
import {
  MAX_PERSONAS,
  MODOS,
  agregarDelCatalogo,
  asignarPersona,
  cambiarCantidad,
  resumenCuenta,
  type ModoDivision,
  type Renglon,
} from "@/lib/cuenta-dividida";
import { crearCuentaDividida } from "@/lib/cuentas.functions";
import { leerMonto } from "@/lib/codi";
import { formatMXN } from "@/lib/format";
import { idUnico } from "@/lib/id-unico";
import { cn } from "@/lib/utils";

const mensaje = (e: unknown) =>
  e instanceof Error ? e.message : "Algo salió mal. Intenta de nuevo.";

/**
 * HND-122: arma una cuenta dividida en la caja. Productos del catálogo o escritos en
 * el momento, y tres formas de dividir. La base reparte y valida al crear.
 */
export function ArmarCuenta({ onCreada }: { onCreada: (cuentaId: string) => void }) {
  const crearFn = useServerFn(crearCuentaDividida);
  const catalogo = useQuery(catalogoCajaQuery);
  const [nombre, setNombre] = useState("");
  const [modo, setModo] = useState<ModoDivision>("iguales");
  const [renglones, setRenglones] = useState<Renglon[]>([]);
  const [totalTexto, setTotalTexto] = useState("");
  const [personas, setPersonas] = useState(2);
  const [personaActiva, setPersonaActiva] = useState(1);
  const [montosTexto, setMontosTexto] = useState<string[]>([""]);
  const [libre, setLibre] = useState({ descripcion: "", precio: "" });
  const [errorLibre, setErrorLibre] = useState<string | null>(null);
  const [intentado, setIntentado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const porProducto = modo === "productos";
  const resumen = resumenCuenta({
    nombre,
    modo,
    renglones,
    totalTexto,
    personas,
    montosTexto,
  });
  const errores = intentado ? resumen.errores : {};

  function cambiarModo(m: ModoDivision) {
    setModo(m);
    if (m === "productos") {
      setPersonas((p) => Math.max(1, p));
      // Lo que ya estaba capturado queda para la persona 1.
      setRenglones((rs) => rs.map((r) => ({ ...r, persona: r.persona ?? 1 })));
    }
  }

  function cambiarPersonas(n: number) {
    const minimo = porProducto ? 1 : 2;
    const nuevo = Math.min(MAX_PERSONAS, Math.max(minimo, n));
    setPersonas(nuevo);
    if (personaActiva > nuevo) setPersonaActiva(nuevo);
    // Los productos de una persona que se quita pasan a la última que queda.
    setRenglones((rs) =>
      rs.map((r) => (r.persona && r.persona > nuevo ? { ...r, persona: nuevo } : r)),
    );
  }

  function agregarLibre() {
    const descripcion = libre.descripcion.trim();
    const precio = leerMonto(libre.precio);
    if (!descripcion) return setErrorLibre("Escribe qué es.");
    if (precio == null) return setErrorLibre("Escribe un precio válido.");
    setRenglones((rs) => [
      ...rs,
      {
        clave: idUnico(),
        productoId: null,
        descripcion: descripcion.slice(0, 80),
        precio,
        cantidad: 1,
        persona: porProducto ? personaActiva : null,
      },
    ]);
    setLibre({ descripcion: "", precio: "" });
    setErrorLibre(null);
  }

  async function crear(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    if (!resumen.cuenta) {
      toast.error("Revisa los datos de la cuenta.");
      return;
    }
    setEnviando(true);
    try {
      const { cuentaId } = await crearFn({ data: resumen.cuenta });
      toast.success("Cuenta abierta");
      onCreada(cuentaId);
    } catch (err) {
      toast.error(mensaje(err));
    } finally {
      setEnviando(false);
    }
  }

  const productos = catalogo.data ?? [];

  return (
    <Card className="shadow-card">
      <CardContent className="p-5">
        <form onSubmit={crear} className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="cuenta-nombre">Nombre de la cuenta</Label>
            <Input
              id="cuenta-nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej.: Mesa 4, Pastel de Lupita"
              maxLength={60}
              aria-invalid={!!errores.nombre}
            />
            {errores.nombre && <MensajeError texto={errores.nombre} />}
          </div>

          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Cómo dividir">
            {(Object.keys(MODOS) as ModoDivision[]).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={modo === m}
                onClick={() => cambiarModo(m)}
                className={cn(
                  "flex min-h-16 flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left",
                  modo === m ? "border-primary bg-accent text-accent-foreground" : "bg-background",
                )}
              >
                <span className="text-sm font-medium">{MODOS[m].nombre}</span>
                <span className="text-xs text-muted-foreground">{MODOS[m].ayuda}</span>
              </button>
            ))}
          </div>

          {modo !== "montos" && (
            <div className="space-y-1.5">
              <Label>{porProducto ? "Personas en la cuenta" : "¿Entre cuántas personas?"}</Label>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => cambiarPersonas(personas - 1)}
                  disabled={personas <= (porProducto ? 1 : 2)}
                  aria-label="Una persona menos"
                >
                  <Minus />
                </Button>
                <span
                  className="w-10 text-center text-2xl font-bold tabular-nums"
                  aria-live="polite"
                >
                  {personas}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => cambiarPersonas(personas + 1)}
                  disabled={personas >= MAX_PERSONAS}
                  aria-label="Una persona más"
                >
                  <Plus />
                </Button>
              </div>
              {errores.personas && <MensajeError texto={errores.personas} />}
            </div>
          )}

          <fieldset className="space-y-3 rounded-xl border p-4">
            <legend className="px-1 text-sm font-medium">
              Productos {modo === "productos" ? "" : "(opcional)"}
            </legend>

            {porProducto && (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  Elige de quién es lo que vas agregando:
                </p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Persona">
                  {Array.from({ length: personas }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={personaActiva === n}
                      onClick={() => setPersonaActiva(n)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-sm",
                        personaActiva === n
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background",
                      )}
                    >
                      Persona {n}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {productos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {productos.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setRenglones((rs) =>
                        agregarDelCatalogo(rs, p, porProducto ? personaActiva : null, idUnico()),
                      )
                    }
                    className="rounded-lg border bg-background px-3 py-2 text-left text-sm hover:bg-accent"
                  >
                    <span className="block font-medium">{p.nombre}</span>
                    <span className="text-xs text-muted-foreground">{formatMXN(p.precio)}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-start gap-2">
              <Input
                aria-label="Producto que no está en la lista"
                placeholder="Otro producto"
                value={libre.descripcion}
                maxLength={80}
                className="min-w-[10rem] flex-1"
                onChange={(e) => {
                  setLibre((l) => ({ ...l, descripcion: e.target.value }));
                  setErrorLibre(null);
                }}
              />
              <Input
                aria-label="Precio"
                placeholder="Precio"
                inputMode="decimal"
                value={libre.precio}
                className="w-28"
                onChange={(e) => {
                  setLibre((l) => ({ ...l, precio: e.target.value }));
                  setErrorLibre(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    agregarLibre();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={agregarLibre}>
                <Plus /> Agregar
              </Button>
            </div>
            {errorLibre && <MensajeError texto={errorLibre} />}

            {renglones.length > 0 && (
              <ul className="divide-y rounded-md border">
                {renglones.map((r) => (
                  <li key={r.clave} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.descripcion}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.cantidad} × {formatMXN(r.precio)} = {formatMXN(r.precio * r.cantidad)}
                      </p>
                    </div>
                    {porProducto && (
                      <select
                        aria-label={`De quién es ${r.descripcion}`}
                        value={r.persona ?? ""}
                        onChange={(e) =>
                          setRenglones((rs) => asignarPersona(rs, r.clave, Number(e.target.value)))
                        }
                        className="h-9 rounded-md border bg-background px-2 text-sm"
                      >
                        {r.persona == null && <option value="">¿De quién?</option>}
                        {Array.from({ length: personas }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            Persona {n}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setRenglones((rs) => cambiarCantidad(rs, r.clave, -1))}
                        aria-label={
                          r.cantidad === 1
                            ? `Quitar ${r.descripcion}`
                            : `Uno menos de ${r.descripcion}`
                        }
                      >
                        {r.cantidad === 1 ? <Trash2 /> : <Minus />}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setRenglones((rs) => cambiarCantidad(rs, r.clave, 1))}
                        aria-label={`Uno más de ${r.descripcion}`}
                      >
                        <Plus />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {errores.renglones && <MensajeError texto={errores.renglones} />}
          </fieldset>

          {!porProducto && renglones.length === 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="cuenta-total">Total de la cuenta</Label>
              <div className="flex items-center gap-2 rounded-xl border bg-background px-4 focus-within:ring-2 focus-within:ring-ring/50">
                <span className="text-2xl font-semibold text-muted-foreground">$</span>
                <input
                  id="cuenta-total"
                  inputMode="decimal"
                  autoComplete="off"
                  value={totalTexto}
                  onChange={(e) => setTotalTexto(e.target.value)}
                  placeholder="0.00"
                  className="h-14 w-full bg-transparent text-3xl font-bold tabular-nums outline-none"
                  aria-invalid={!!errores.total}
                />
              </div>
              {errores.total && <MensajeError texto={errores.total} />}
            </div>
          )}

          {modo === "montos" && (
            <div className="space-y-2">
              <Label>¿Cuánto pone cada quien?</Label>
              <p className="text-xs text-muted-foreground">
                Escribe los que ya sepas. Podrás sumar más personas después.
              </p>
              {montosTexto.map((m, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-sm text-muted-foreground">
                    Persona {i + 1}
                  </span>
                  <Input
                    aria-label={`Monto de la persona ${i + 1}`}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={m}
                    onChange={(e) =>
                      setMontosTexto((ms) => ms.map((x, j) => (j === i ? e.target.value : x)))
                    }
                  />
                  {montosTexto.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setMontosTexto((ms) => ms.filter((_, j) => j !== i))}
                      aria-label={`Quitar a la persona ${i + 1}`}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              ))}
              {montosTexto.length < MAX_PERSONAS && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMontosTexto((ms) => [...ms, ""])}
                >
                  <Plus /> Otra persona
                </Button>
              )}
              {errores.montos && <MensajeError texto={errores.montos} />}
            </div>
          )}

          <Vista resumen={resumen} modo={modo} />

          <Button className="h-12 w-full text-base" disabled={enviando}>
            {enviando ? <Loader2 className="animate-spin" /> : <UsersRound />} Abrir cuenta
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function MensajeError({ texto }: { texto: string }) {
  return (
    <p className="text-xs text-destructive" role="alert">
      {texto}
    </p>
  );
}

/** Vista previa: cuánto paga cada persona con lo capturado hasta ahora. */
function Vista({
  resumen,
  modo,
}: {
  resumen: ReturnType<typeof resumenCuenta>;
  modo: ModoDivision;
}) {
  if (resumen.total == null) return null;
  return (
    <div className="space-y-2 rounded-xl bg-muted/50 p-4 text-sm" aria-live="polite">
      <div className="flex justify-between font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{formatMXN(resumen.total)}</span>
      </div>
      {resumen.partes.length > 0 && (
        <ul className="space-y-1">
          {resumen.partes.map((monto, i) => (
            <li key={i} className="flex justify-between text-muted-foreground">
              <span>Persona {i + 1}</span>
              <span className="tabular-nums text-foreground">{formatMXN(monto)}</span>
            </li>
          ))}
        </ul>
      )}
      {modo === "montos" && resumen.sinRepartir > 0 && (
        <p className="flex justify-between text-muted-foreground">
          <span>Falta por repartir</span>
          <span className="tabular-nums">{formatMXN(resumen.sinRepartir)}</span>
        </p>
      )}
    </div>
  );
}

/** Cuenta recién abierta: cuánto le toca a cada persona (RLS: su org). */
export function CuentaAbierta({ cuentaId, onNueva }: { cuentaId: string; onNueva: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["cuenta-dividida", cuentaId],
    queryFn: async () => {
      const [cuenta, partes] = await Promise.all([
        supabase
          .from("split_bills_resumen")
          .select("nombre, total, falta, modo, asignado")
          .eq("id", cuentaId)
          .single(),
        supabase
          .from("split_bill_parts_resumen")
          .select("id, numero, monto, falta")
          .eq("bill_id", cuentaId)
          .order("numero"),
      ]);
      if (cuenta.error) throw cuenta.error;
      if (partes.error) throw partes.error;
      return { cuenta: cuenta.data, partes: partes.data };
    },
  });

  if (q.isPending) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Abriendo la cuenta…
      </p>
    );
  }
  if (q.error || !q.data) {
    return (
      <p className="text-sm text-destructive">No pudimos cargar la cuenta. Recarga la página.</p>
    );
  }
  const { cuenta, partes } = q.data;
  const sinRepartir = Number(cuenta.total) - Number(cuenta.asignado);

  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CheckCircle2 className="size-5 text-success" /> Cuenta abierta: {cuenta.nombre}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {MODOS[cuenta.modo as ModoDivision].nombre} · Total {formatMXN(cuenta.total)}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="divide-y rounded-md border">
          {partes.map((p) => (
            <li key={p.id} className="flex justify-between px-3 py-2 text-sm">
              <span>Persona {p.numero}</span>
              <span className="font-medium tabular-nums">{formatMXN(p.monto)}</span>
            </li>
          ))}
          {partes.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">Aún nadie dice cuánto pone.</li>
          )}
        </ul>
        {sinRepartir > 0.005 && (
          <p className="text-sm text-muted-foreground">
            Falta por repartir: {formatMXN(sinRepartir)}
          </p>
        )}
        <p className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          La cuenta quedó guardada. El cobro por persona (QR o a su celular) llega en la siguiente
          actualización de la caja.
        </p>
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            void qc.invalidateQueries({ queryKey: ["cuenta-dividida", cuentaId] });
            onNueva();
          }}
        >
          Armar otra cuenta
        </Button>
      </CardContent>
    </Card>
  );
}
