import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { masVendidos } from "@/lib/cuenta-dividida";
import { formatMXN } from "@/lib/format";
import { DIAS_RESUMEN, inicioDeDia } from "@/lib/resumen";

/**
 * Lo más vendido en los últimos días, a partir de los productos de las cuentas
 * divididas ya pagadas (RLS: su org). Sin datos no se muestra.
 */
export function MasVendidos() {
  const q = useQuery({
    queryKey: ["mas-vendidos"],
    queryFn: async () => {
      const desde = inicioDeDia(new Date(Date.now() - (DIAS_RESUMEN - 1) * 86_400_000));
      const { data, error } = await supabase
        .from("split_bill_items")
        .select(
          "product_id, descripcion, cantidad, precio_unitario, split_bills!inner(estado, paid_at)",
        )
        .eq("split_bills.estado", "pagada")
        .gte("split_bills.paid_at", desde.toISOString())
        .limit(2000);
      if (error) throw error;
      return masVendidos(data);
    },
  });

  const lista = q.data ?? [];
  if (q.isPending || q.error || lista.length === 0) return null;
  const maximo = lista[0]!.cantidad;

  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Trophy className="size-4" /> Lo más vendido
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Últimos {DIAS_RESUMEN} días, de las cuentas armadas con productos.
        </p>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3">
          {lista.map((p, i) => (
            <li key={p.nombre} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">
                  {i + 1}. {p.nombre}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {p.cantidad} · {formatMXN(p.importe)}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(p.cantidad / maximo) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
