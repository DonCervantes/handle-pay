import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2, Plus, QrCode, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cancelarCobro, crearCobro } from "@/lib/cobros.functions";
import { agregarParteCuenta } from "@/lib/cuentas.functions";
import { MODOS, estadoParte, type ModoDivision } from "@/lib/cuenta-dividida";
import { leerMonto, telefonoValido } from "@/lib/codi";
import { formatMXN } from "@/lib/format";
import { idUnico } from "@/lib/id-unico";

const mensaje = (e: unknown) =>
  e instanceof Error ? e.message : "Algo salió mal. Intenta de nuevo.";

/** Cobro recién creado para una persona; la caja lo muestra con su QR o aviso de push. */
export type CobroDePersona = {
  cobroId: string;
  creadoEn: string;
  qr: string | null;
  monto: number;
  tipo: "qr" | "push";
  telefono?: string;
  etiqueta: string;
};

export const cuentaKey = (cuentaId: string) => ["cuenta-dividida", cuentaId] as const;

/**
 * HND-123: cuenta abierta. Muestra quién ya pagó y cuánto falta, y cobra a cada
 * persona con un cobro CoDi normal (QR o a su celular). La cuenta se cierra sola en
 * la base cuando lo pagado llega al total.
 */
export function CuentaAbierta({
  cuentaId,
  onCobrar,
  onNueva,
}: {
  cuentaId: string;
  onCobrar: (c: CobroDePersona) => void;
  onNueva: () => void;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: cuentaKey(cuentaId),
    queryFn: async () => {
      const [cuenta, partes] = await Promise.all([
        supabase
          .from("split_bills_resumen")
          .select("nombre, total, pagado, falta, modo, asignado, estado, excedente")
          .eq("id", cuentaId)
          .single(),
        supabase
          .from("split_bill_parts_resumen")
          .select("id, numero, monto, pagado, falta, cobro_pendiente_id, excedente")
          .eq("bill_id", cuentaId)
          .order("numero"),
      ]);
      if (cuenta.error) throw cuenta.error;
      if (partes.error) throw partes.error;
      return { cuenta: cuenta.data, partes: partes.data };
    },
    // Respaldo del tiempo real mientras la cuenta siga abierta.
    refetchInterval: (consulta) =>
      consulta.state.data?.cuenta.estado === "abierta" ? 5000 : false,
  });

  // Tiempo real: cualquier cobro de la org que cambie puede ser de esta cuenta.
  useEffect(() => {
    const canal = supabase
      .channel(`cuenta-${cuentaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "charges" }, () =>
        qc.invalidateQueries({ queryKey: cuentaKey(cuentaId) }),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "split_bills", filter: `id=eq.${cuentaId}` },
        () => qc.invalidateQueries({ queryKey: cuentaKey(cuentaId) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [cuentaId, qc]);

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
  const completa = cuenta.estado === "pagada";
  const sinRepartir = Math.round((Number(cuenta.total) - Number(cuenta.asignado)) * 100) / 100;
  const refrescar = () => qc.invalidateQueries({ queryKey: cuentaKey(cuentaId) });

  return (
    <Card className={completa ? "border-success/40 shadow-card" : "shadow-card"}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {completa && <CheckCircle2 className="size-5 text-success" />}
          {cuenta.nombre}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {MODOS[cuenta.modo as ModoDivision].nombre} · Total {formatMXN(cuenta.total)}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 text-center" aria-live="polite">
          <div className="rounded-xl bg-success/10 p-3">
            <p className="text-xs text-muted-foreground">Pagado</p>
            <p className="text-xl font-bold tabular-nums">{formatMXN(cuenta.pagado)}</p>
          </div>
          <div className={`rounded-xl p-3 ${completa ? "bg-success/10" : "bg-muted"}`}>
            <p className="text-xs text-muted-foreground">Falta</p>
            <p className="text-xl font-bold tabular-nums">{formatMXN(cuenta.falta)}</p>
          </div>
        </div>
        {completa && (
          <p className="text-center font-semibold text-success" role="status">
            ¡Cuenta completa! Todos pagaron.
          </p>
        )}
        {Number(cuenta.excedente) > 0 && (
          <p
            className="rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
            role="alert"
          >
            Se cobraron {formatMXN(cuenta.excedente)} de más: alguien pagó un cobro que ya había
            vencido. CoDi no hace devoluciones automáticas; devuélveselo en efectivo o por
            transferencia.
          </p>
        )}

        <ul className="space-y-2">
          {partes.map((p) => (
            <FilaPersona
              key={p.id}
              parte={p}
              cuentaNombre={cuenta.nombre ?? "Cuenta"}
              onCobrar={onCobrar}
              onCambio={refrescar}
            />
          ))}
          {partes.length === 0 && (
            <li className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
              Aún nadie dice cuánto pone.
            </li>
          )}
        </ul>

        {!completa && cuenta.modo === "montos" && sinRepartir > 0 && (
          <AgregarPersona cuentaId={cuentaId} sinRepartir={sinRepartir} onAgregada={refrescar} />
        )}

        <Button variant="outline" className="w-full" onClick={onNueva}>
          {completa ? "Armar otra cuenta" : "Salir de la cuenta"}
        </Button>
        {!completa && (
          <p className="text-center text-xs text-muted-foreground">
            La cuenta queda abierta hasta que todos paguen.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

type Parte = {
  id: string | null;
  numero: number | null;
  monto: number | null;
  pagado: number | null;
  falta: number | null;
  cobro_pendiente_id: string | null;
  excedente: number | null;
};

function FilaPersona({
  parte,
  cuentaNombre,
  onCobrar,
  onCambio,
}: {
  parte: Parte;
  cuentaNombre: string;
  onCobrar: (c: CobroDePersona) => void;
  onCambio: () => void;
}) {
  const crearFn = useServerFn(crearCobro);
  const cancelarFn = useServerFn(cancelarCobro);
  const [celular, setCelular] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const estado = estadoParte(parte);
  const falta = Number(parte.falta);
  const etiqueta = `Persona ${parte.numero} · ${cuentaNombre}`;

  async function cobrar(tipo: "qr" | "push") {
    let telefono: string | undefined;
    if (tipo === "push") {
      const limpio = telefonoValido(celular ?? "");
      if (!limpio) {
        toast.error("Escribe el celular de 10 dígitos.");
        return;
      }
      telefono = limpio;
    }
    setOcupado(true);
    try {
      const r = await crearFn({
        data: {
          monto: falta,
          tipo,
          ...(telefono ? { telefono } : {}),
          idempotencyKey: idUnico(),
          splitPartId: parte.id!,
        },
      });
      onCobrar({
        cobroId: r.cobroId,
        creadoEn: r.creadoEn,
        qr: r.qr,
        monto: r.neto,
        tipo,
        ...(telefono ? { telefono } : {}),
        etiqueta,
      });
    } catch (e) {
      toast.error(mensaje(e));
      onCambio();
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar() {
    if (!parte.cobro_pendiente_id) return;
    setOcupado(true);
    try {
      await cancelarFn({ data: { cobroId: parte.cobro_pendiente_id } });
      toast.success("Cobro cancelado");
    } catch (e) {
      toast.error(mensaje(e));
    } finally {
      setOcupado(false);
      onCambio();
    }
  }

  return (
    <li className="rounded-xl border p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-medium">Persona {parte.numero}</p>
          <p className="text-xs text-muted-foreground">
            {formatMXN(parte.monto)}
            {Number(parte.pagado) > 0 && estado !== "pagada" && (
              <> · pagó {formatMXN(parte.pagado)}</>
            )}
            {Number(parte.excedente) > 0 && (
              <span className="text-warning"> · pagó {formatMXN(parte.excedente)} de más</span>
            )}
          </p>
        </div>
        {estado === "pagada" ? (
          <span className="flex items-center gap-1 text-sm font-medium text-success">
            <CheckCircle2 className="size-4" /> Pagó
          </span>
        ) : estado === "en_curso" ? (
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <Clock className="size-4" /> Cobro en curso
          </span>
        ) : (
          <span className="text-sm font-semibold tabular-nums">Falta {formatMXN(falta)}</span>
        )}
      </div>

      {estado === "por_cobrar" && (
        <div className="mt-3 space-y-2">
          {celular === null ? (
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" disabled={ocupado} onClick={() => void cobrar("qr")}>
                {ocupado ? <Loader2 className="animate-spin" /> : <QrCode />} Código QR
              </Button>
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setCelular("")}>
                <Smartphone /> A su celular
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input
                type="tel"
                inputMode="numeric"
                aria-label={`Celular de la persona ${parte.numero}`}
                placeholder="55 1234 5678"
                value={celular}
                autoFocus
                onChange={(e) => setCelular(e.target.value)}
              />
              <Button size="sm" disabled={ocupado} onClick={() => void cobrar("push")}>
                {ocupado ? <Loader2 className="animate-spin" /> : <Smartphone />} Enviar
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => setCelular(null)}
                aria-label="Cancelar envío al celular"
              >
                <X />
              </Button>
            </div>
          )}
        </div>
      )}

      {estado === "en_curso" && (
        <div className="mt-2 flex justify-end">
          <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => void cancelar()}>
            {ocupado ? <Loader2 className="animate-spin" /> : <X />} Cancelar cobro
          </Button>
        </div>
      )}
    </li>
  );
}

function AgregarPersona({
  cuentaId,
  sinRepartir,
  onAgregada,
}: {
  cuentaId: string;
  sinRepartir: number;
  onAgregada: () => void;
}) {
  const agregarFn = useServerFn(agregarParteCuenta);
  const [monto, setMonto] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function agregar() {
    const leido = leerMonto(monto);
    if (leido == null) {
      toast.error("Escribe un monto válido.");
      return;
    }
    setOcupado(true);
    try {
      await agregarFn({ data: { cuentaId, monto: leido } });
      setMonto("");
      onAgregada();
    } catch (e) {
      toast.error(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-dashed p-3">
      <p className="text-sm">
        Falta por repartir: <span className="font-semibold">{formatMXN(sinRepartir)}</span>
      </p>
      <div className="flex gap-2">
        <Input
          inputMode="decimal"
          aria-label="Cuánto pone la nueva persona"
          placeholder="¿Cuánto pone?"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void agregar();
          }}
        />
        <Button variant="outline" disabled={ocupado} onClick={() => void agregar()}>
          {ocupado ? <Loader2 className="animate-spin" /> : <Plus />} Otra persona
        </Button>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="w-full"
        onClick={() => setMonto(String(sinRepartir))}
      >
        Que la siguiente persona ponga todo lo que falta
      </Button>
    </div>
  );
}

/**
 * HND-125: cuentas abiertas del negocio para retomarlas (RLS: su org). Se actualiza en
 * tiempo real cuando cambia una cuenta.
 */
export function CuentasAbiertas({ onAbrir }: { onAbrir: (cuentaId: string) => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["cuentas-abiertas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("split_bills_resumen")
        .select("id, nombre, total, falta, personas, personas_pagadas, created_at")
        .eq("estado", "abierta")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
    refetchInterval: 15_000,
  });

  useEffect(() => {
    const canal = supabase
      .channel("cuentas-abiertas")
      .on("postgres_changes", { event: "*", schema: "public", table: "split_bills" }, () =>
        qc.invalidateQueries({ queryKey: ["cuentas-abiertas"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [qc]);

  const cuentas = q.data ?? [];
  if (q.isPending || q.error || cuentas.length === 0) return null;
  return (
    <Card className="mb-4 shadow-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Cuentas abiertas</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {cuentas.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onAbrir(c.id!)}
                className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:opacity-80"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.nombre}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.personas_pagadas} de {c.personas} pagaron · {formatHora(c.created_at)}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  Falta {formatMXN(c.falta)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

const formatHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" }) : "";
