import { supabase } from "@/integrations/supabase/client";
import { ordenarCatalogo } from "@/lib/productos";

export type Producto = { id: string; nombre: string; precio: number; activo: boolean };

export const catalogoKey = (businessId: string) => ["catalogo-productos", businessId] as const;

/** Productos del negocio (RLS: su org). La caja usa la misma consulta en HND-122. */
export function catalogoQuery(businessId: string) {
  return {
    queryKey: catalogoKey(businessId),
    queryFn: async (): Promise<Producto[]> => {
      const { data, error } = await supabase
        .from("products")
        .select("id, nombre, precio, activo")
        .eq("business_id", businessId);
      if (error) throw error;
      return ordenarCatalogo(data.map((p) => ({ ...p, precio: Number(p.precio) })));
    },
  };
}
