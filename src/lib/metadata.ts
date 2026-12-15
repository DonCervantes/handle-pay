/**
 * Dirección completa de un archivo público. WhatsApp, Facebook y X piden la imagen
 * de vista previa (og:image) con dominio; VITE_SITIO_URL se fija al compilar
 * (ej. https://handle-pay.example.workers.dev). Sin ella queda la ruta relativa.
 */
export function urlPublica(ruta: string) {
  const sitio = (import.meta.env["VITE_SITIO_URL"] ?? "").replace(/\/+$/, "");
  return `${sitio}${ruta}`;
}

export function pageMeta(title: string, description: string) {
  return {
    meta: [
      { title: `${title} — Handle` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} — Handle` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
