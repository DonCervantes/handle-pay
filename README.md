<div align="center">

<img src="public/handle-logo.png" alt="Handle Peyments" width="360" />

**El cobro de tu changarro, en tu mano.**

Cobros con CoDi desde el celular, cuentas divididas, puntos de lealtad y un mapa de negocios
para la tiendita, la carnicería y la taquería de México.

**🌐 Pruébalo en vivo:** [handle-pay.cruzcervantesdanieladrianelias.workers.dev](https://handle-pay.cruzcervantesdanieladrianelias.workers.dev) · [Mapa de changarros](https://handle-pay.cruzcervantesdanieladrianelias.workers.dev/mapa)

<sub>Desplegado en Cloudflare Workers. Los cobros están en modo de pruebas (no se mueve dinero).</sub>

</div>

---

## ¿Qué es Handle?

Los changarros cobran en efectivo o con terminales de tarjeta que cuestan renta y comisión.
**Handle** convierte el celular del negocio en su terminal de cobro con **CoDi** (el sistema de
pagos del Banco de México, vía [Pey](https://docs.pey.mx)): el cliente paga desde la app de su
banco y el dinero llega directo a la cuenta del negocio. Encima de eso, Handle le da al negocio
herramientas para que sus clientes regresen.

## ✨ Qué puede hacer

| | |
|---|---|
| 💸 **Cobrar con CoDi** | Código QR en pantalla o solicitud de pago al celular del cliente. Cada pago se concilia solo (webhook firmado de Pey, con consulta de respaldo). |
| 🧾 **Cuenta dividida** *(nuevo)* | Divide una cuenta en partes iguales, por montos libres o por producto. Cada persona paga lo suyo y la caja muestra quién pagó y cuánto falta, sin sumar comprobantes a mano. |
| 📦 **Catálogo de productos** | El dueño da de alta sus productos y precios; la caja los toca para armar la cuenta. Reporte de lo más vendido. |
| 🎁 **Puntos de lealtad** | Los clientes ganan puntos en cada compra y los usan como descuento en ese negocio; niveles nuevo, de confianza y VIP. Los puntos no son dinero. |
| 🗺️ **Mapa de changarros** | Mapa público con los negocios de la red, filtros por categoría y recomendados. Nunca publica datos fiscales ni bancarios. |
| ✅ **Red y verificación (KYB)** | El negocio sube su expediente; la red Handle lo revisa, aprueba o pide corregir documentos específicos. |
| 📊 **Resumen del negocio** | Ventas de hoy, cobros, puntos y clientes que regresan. |

## 🛠️ Stack

- **App:** TanStack Start (React 19, TypeScript, Vite) + Tailwind CSS + shadcn/ui, con Bun.
- **Datos:** Supabase (PostgreSQL + Auth + Storage). Multi-tenant por `org_id` con RLS en todas las tablas; las operaciones de dinero y puntos son funciones SQL atómicas.
- **Pagos:** Pey (CoDi) detrás de la interfaz `ProveedorPagos`, con un simulador para desarrollar (`PAYMENTS_PROVIDER=mock`).
- **Mapa:** MapLibre + OpenStreetMap; geocodificación con Nominatim.
- **Deploy:** Cloudflare Workers (Nitro).

## 🚀 Cómo correrlo en local

```bash
bun install
cp .env.example .env     # pide los valores al dueño del proyecto (nunca se versionan)
bun run dev              # http://localhost:8080
bun run test             # Vitest
```

Usa `PAYMENTS_PROVIDER="mock"` para desarrollar: los cobros se simulan y no se mueve dinero.
Pey no tiene sandbox, así que `pey` cobra dinero real.

## 📚 Documentación

| Documento | Para qué |
|---|---|
| [`docs/05-estado-del-proyecto.md`](docs/05-estado-del-proyecto.md) | **Empieza aquí:** qué está hecho, qué falta y cómo trabajar en paralelo |
| [`AGENTS.md`](AGENTS.md) | Reglas de arquitectura que no se rompen |
| [`docs/04-backlog-tickets.md`](docs/04-backlog-tickets.md) | Tickets HND-### con su criterio de aceptación |
| [`docs/00-PRD.md`](docs/00-PRD.md) · [`01-TDR.md`](docs/01-TDR.md) · [`02-arquitectura-backend.md`](docs/02-arquitectura-backend.md) | Producto, decisiones técnicas y backend |
| [`DEPLOY.md`](DEPLOY.md) | Cómo desplegar a Cloudflare |
| [`BITACORA.md`](BITACORA.md) | Registro de cambios, lo más reciente arriba |

---

<div align="center">
<sub>Handle Peyments — el cobro de tu changarro, en tu mano.</sub>
</div>
