# Estado del proyecto Handle — traspaso para trabajo en paralelo

**Última actualización:** 15 de diciembre de 2026
**Qué es Handle:** cobros CoDi (vía Pey) + programa de puntos para changarros mexicanos (abarrotes, carnicerías, taquerías), con validación KYB de negocios, red de afiliados y mapa real.

Lectura obligada antes de empezar, en este orden:

1. Este archivo.
2. [`AGENTS.md`](../AGENTS.md): reglas de arquitectura.
3. [`docs/00-PRD.md`](00-PRD.md), [`01-TDR.md`](01-TDR.md), [`02-arquitectura-backend.md`](02-arquitectura-backend.md).
4. [`docs/04-backlog-tickets.md`](04-backlog-tickets.md): todos los tickets HND-### con su criterio de aceptación.

---

## 1. Cómo levantarlo en local

```bash
bun install
cp .env.example .env     # pide los valores al dueño del proyecto (nunca se versionan)
bun run dev              # http://localhost:8080
bun run test             # Vitest
set -a; source .env; set +a; bun run test:e2e   # Playwright (solo PAYMENTS_PROVIDER=mock; levanta la app en :8081)
```

- **Stack:** TanStack Start (React 19, TS, Vite), Tailwind + shadcn/ui, Bun.
- **Base de datos:** Supabase, proyecto `handle-pey` (ref `eilyixikcuwukejtbjgo`). **Es una sola base compartida**: no hay copia local por persona (ver §6).
- **Cobros:** `PAYMENTS_PROVIDER="mock"` (simulador, no mueve dinero) para desarrollar. `pey` usa la API real de Pey, que **no tiene sandbox**: cada cobro es dinero real.
- **Login:** magic link por correo. El SMTP incluido de Supabase solo envía a miembros del equipo del proyecto Supabase. Para probar sin correo, usa la API admin `generate_link` con la service role y abre el enlace.
- **Deploy:** el sitio ya corre en Cloudflare Workers en modo `mock` (ver [`DEPLOY.md`](../DEPLOY.md)); el deploy es manual desde GitHub Actions.

---

## 2. Lo que ya está hecho

| Fase | Tickets | Qué hay |
|---|---|---|
| 0 · Base | HND-001 a 005 | Proyecto Supabase, esquema multi-tenant por `org_id`, RLS en todas las tablas, roles, preset de Cloudflare |
| 1 · Acceso | HND-010 a 013 | Magic link, 3 tipos de alta (dueño, cliente e invitación de equipo vía `team_invites`), permisos por rol en `src/lib/roles.ts`, bajas de equipo (inactivo + ban) |
| 2 · KYB | HND-020 a 025, 114, 115 | Expediente en `/negocio`, 4 documentos en bucket privado `kyb`, revisión por `admin_red` en `/red` con **rechazo por documento** (HND-114), geocodificación al aprobar y pin movible por la red |
| 3 · Cobros | HND-030 a 035, 116 | Cuenta CoDi, caja (`/caja`) con QR y push, webhooks firmados (Standard Webhooks) e idempotentes, conciliación atómica `registrar_pago_pey()`, consulta a Pey de respaldo, job que vence cobros, ventas del día |
| 4 · Puntos | HND-040 a 045 | Reglas por negocio, acumulación y canje, niveles, vigencia por inactividad, monedero del cliente (`/monedero`) |
| 5 · Mapa | HND-050 a 053 | `/mapa` y `/mapa/$id` públicos con `negocios_publicos()` (sin RFC, CURP ni datos bancarios), filtros, recomendados |
| 6 · Lanzamiento | HND-060, 005 | Landing, logo de Handle Peyments, deploy en Cloudflare Workers (modo `mock`) |
| 7 · Cuenta dividida | HND-120 a 125 | Catálogo de productos, armar cuenta en la caja (iguales, montos libres o por producto), cobro por persona (QR o push), avance en vivo, cuentas abiertas, aviso de pago de más, reporte "Lo más vendido" |

**Verificación:** pruebas SQL en `supabase/tests/` (todas terminan en `ERROR: OK` y se revierten), Vitest (196 pruebas), `tsc` y revisión en navegador por rol.

---

## 3. Reglas del programa de puntos

- **Valor y uso:** 1 punto = $1 MXN de descuento, válido solo en el negocio donde se ganó. No es dinero: no se retira ni se transfiere, lo que lo deja fuera de la Ley Fintech.
- **Cómo se gana:** sobre lo **pagado** (monto − descuento) × `porcentaje` de la regla × multiplicador del nivel, con tope opcional por compra. En pantalla se muestran enteros hacia abajo (`formatPuntos`).
- **Niveles,** según compras pagadas en toda la red; el nivel nunca baja:

  | Nivel | Compras pagadas | Multiplicador |
  |---|---|---|
  | nuevo | 0 | ×1 |
  | confianza | 5 | ×1.25 |
  | vip | 20 | ×1.5 |

- **Canje:** máximo `canje_max_porcentaje` de la compra (default 50%, máximo 90%); los puntos se **reservan** al crear el cobro y **se devuelven** si se cancela o vence. Si un pago llega tarde, se vuelven a descontar; si ya no alcanzan, el negocio absorbe el descuento.
- **Vigencia:** el saldo vence si el cliente pasa `vigencia_dias` sin movimientos en ese negocio.
- **Escritura:** el ledger `point_transactions` es inmutable y solo lo escribe el servidor (service_role).
- **Cuenta dividida:** sin puntos en esta versión (los participantes son anónimos).

---

## 4. Lo que falta

### Fase 6 · Antes de producción (no se puede hacer solo con código)

| Ticket | Qué falta |
|---|---|
| HND-061 | Datos del responsable (domicilio y correo) y **revisión legal** del aviso de privacidad y términos; luego `BORRADOR_LEGAL = false` en `src/lib/legal.ts` |
| HND-062 | Supabase Auth (Site URL y Redirect URLs del dominio final), **SMTP propio**, webhook de Pey en el portal con su `PEY_WEBHOOK_SECRET`, pasar a `PAYMENTS_PROVIDER=pey`, **rotar llaves** (Pey y la secreta de Supabase), proveedor de teselas para el mapa, variables de GitHub (`VITE_*`, incluida `VITE_SITIO_URL`) |

### Fase 7 · Cuenta dividida: cierre

- **Prueba real con Pey:** un QR de $0.01 para una persona de una cuenta, pagado por el dueño desde su banco, para confirmar la conciliación con dinero real (el simulador ya pasa todo el flujo).
- **Riesgo de costo (actualizado 2026-12-15):** la documentación pública de Pey ([docs.pey.mx](https://docs.pey.mx)) dice que su API de CoDi **no tiene costo por el momento** (sin comisión, sin cuota de alta ni plan mensual), así que dividir una cuenta en varios cobros hoy no le cuesta más al negocio. Confirmarlo con Pey antes de producción.

### HND-117 · Comisiones de Pey (en espera)

Los webhooks de CoDi de Pey (`codi.qr.payment_received`, `codi.pn.payment_received`) **no traen ningún campo de comisión**; `amountBreakdown.fee` y `applicationFee` solo aparecen en los links de pago (tarjeta). Como Pey hoy no cobra por CoDi, no hay nada que registrar. Retomarlo si Pey empieza a cobrar o si se agregan pagos con tarjeta (HND-103).

### Futuros (HND-100 a 113)

Están en el backlog y necesitan decisiones de producto antes de construirse (promociones, puntos interoperables, reseñas, tarjeta, PWA, app nativa, multi-sucursal, reportes CFDI, crédito, KYC automático, notificaciones, analítica de red, asistente IA y baja de cuenta conforme a la LFPDPPP, HND-113).

- **Facturas que se concilian solas (pospuesto el 2026-12-14):**
  - **Idea:** un cobro CoDi por factura. Cada pago actualiza el saldo de esa factura y detiene sus recordatorios.
  - **Pendiente de definir:**
    - qué es "factura": CFDI timbrado (requiere PAC y el CSD del negocio), nota de cobro interna, o ligar CFDI emitidos en otro sistema;
    - quién la recibe;
    - si se aceptan abonos;
    - canal y frecuencia de los recordatorios (WhatsApp, correo o SMS);
    - cómo se crean (a mano, importando XML o desde la API v1).

### Decisiones abiertas

- **Mapa:** el teléfono no se publica (puede ser el celular personal); la dirección publicada es la del comprobante del negocio: confirmar que nunca sea un domicilio particular; las teselas de OSM no son para tráfico de producción.
- **`buscarCliente`:** un cajero puede confirmar si un correo existe en la red y ver nombre y nivel. Si preocupa la privacidad, devolver solo el saldo en ese negocio.
- **Pin del mapa:** hoy solo la red lo mueve; el dueño no (`guard_business_write`).
- **"Pagos a proveedores"** (`/pagos`): pantalla base sin alcance definido en el backlog.

### Pendientes fuera de tickets

- **Seguimiento con soporte de Pey** del pago de $0.01 no registrado (noviembre). El reporte (`docs/soporte-pey-pago-no-registrado.md`) **no se versiona** porque trae datos bancarios.
- **Datos de prueba en la base** (negocio "Tienda Prueba Pey", usuario `duena-pey@handle-prueba.mx`): cuentas divididas de prueba (Mesa 7, Mesa 8, Mesa 12, Cooperacha, "Prueba lo más vendido") con sus cobros e ingresos simulados. Borrarlos requiere autorización del dueño.

---

## 5. Convenciones que hay que respetar

- **Acceso:**
  - `src/lib/roles.ts` es la única fuente de verdad de rutas y roles, con denegación por defecto. Un test falla si una ruta privada no tiene regla.
  - Toda función de servidor empieza con `exigirRol(...)` (`src/lib/autorizacion.ts`).
- **Datos:**
  - Lecturas de páginas: cliente del navegador + TanStack Query, con RLS haciendo el filtrado.
  - Lo sensible (dinero, puntos, Pey) va por funciones de servidor con el admin client, siempre filtrando por la org o el cliente de quien llama.
- **Dinero y puntos:**
  - Todo cambio va por funciones SQL atómicas e idempotentes.
  - Nunca hacer `update` directo a `charges.estado` o `descuento_puntos` desde TS.
- **Migraciones:**
  - Un archivo nuevo en `supabase/migrations/` con fecha creciente.
  - Probarlas con un bloque `do $$ … raise exception 'OK' $$` para que se reviertan.
  - Después de aplicarlas, regenerar los tipos y correr los advisors de seguridad.
- **UI:** en español de México, pensada para dueños de changarro. Cajero y cliente usan el marco "simple" (celular, barra inferior); el resto, el de oficina.
- **Secretos:** jamás en el repo, en el chat ni en commits. `.env` está ignorado; `.env.example` lleva los nombres de las variables.

---

## 6. Cómo trabajar dos personas en paralelo

- **Ramas:** una por ticket o fase (`fase-4-puntos`, `fase-5-mapa`) y PR a `main`. No hacer force push a `main`.
- **Reparto propuesto:** una persona termina la **Fase 4** (caja, negocio, monedero, cobros) y la otra empieza la **Fase 5** (mapa: rutas públicas nuevas y una vista SQL nueva). Casi no comparten archivos.
- **Archivos que ambos pueden tocar:**
  - `src/lib/roles.ts` (nuevas rutas);
  - `src/integrations/supabase/types.ts` (tipos generados);
  - `docs/04-backlog-tickets.md`.

  Haz cambios pequeños en ellos y rebase antes del PR.
- **La base de Supabase es compartida:** una migración aplicada afecta a ambos al instante.
  - Avisa antes de aplicar.
  - No borres datos ajenos.
  - Si una migración cambia una función que el otro usa, coordinen.
  - Para aislarse por completo, Supabase permite *branches* de la base (cuesta extra) o `supabase start` en local con Docker.
- **Acceso que necesita la segunda persona:**
  - colaborador en el repo de GitHub;
  - miembro del proyecto Supabase, para el panel y para recibir los magic links;
  - los valores del `.env`, compartidos por un canal seguro y no por el repo.
