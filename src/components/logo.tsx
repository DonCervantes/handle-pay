import { cn } from "@/lib/utils";

/**
 * Logo de Handle Peyments; cambia a la versión crema en modo oscuro.
 * Los archivos viven en public/ (HND-060), así que cargan igual en local y en producción.
 * Se generan desde el PNG original con fondo transparente (192 px de alto).
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-9 items-center", className)}>
      <img
        src="/handle-logo.png"
        alt="Handle Peyments"
        width={803}
        height={192}
        className="h-full w-auto dark:hidden"
      />
      <img
        src="/handle-logo-dark.png"
        alt="Handle Peyments"
        width={803}
        height={192}
        className="hidden h-full w-auto dark:block"
      />
    </span>
  );
}
