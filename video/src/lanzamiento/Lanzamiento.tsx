// Video de lanzamiento de Handle Peyments para historias de Instagram (1080×1920, 40 s).
// Estilo minimalista de keynote: fondo oscuro, tipografía grande, un mensaje por escena.
// La música (public/lanzamiento/musica.wav) es original y la genera lanzamiento/musica.py;
// sus cortes caen cada 2.5 s (96 BPM), igual que las escenas de ESCENAS.
import type { CSSProperties, ReactNode } from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ESCENAS, FPS_LANZAMIENTO, s } from "./guion";

const C = {
  fondo: "#0b0a09",
  crema: "#f3eee2",
  gris: "#8f877a",
  oro: "#c9a77b",
  tarjeta: "#171513",
  borde: "#2a2723",
  verde: "#7fc59a",
};
const LETRA = "'Segoe UI Variable Display', 'Segoe UI', 'SF Pro Display', -apple-system, Arial, sans-serif";

export function Lanzamiento() {
  return (
    <AbsoluteFill style={{ backgroundColor: C.fondo, fontFamily: LETRA, color: C.crema }}>
      <Brillo />
      <Sequence from={s(ESCENAS.logo[0])} durationInFrames={s(ESCENAS.logo[1] - ESCENAS.logo[0])}>
        <EscenaLogo />
      </Sequence>
      <Sequence from={s(ESCENAS.presentamos[0])} durationInFrames={s(5)}>
        <EscenaPresentamos />
      </Sequence>
      <Sequence from={s(ESCENAS.codi[0])} durationInFrames={s(5)}>
        <EscenaCodi />
      </Sequence>
      <Sequence from={s(ESCENAS.dividida[0])} durationInFrames={s(7.5)}>
        <EscenaCuentaDividida />
      </Sequence>
      <Sequence from={s(ESCENAS.catalogo[0])} durationInFrames={s(5)}>
        <EscenaCatalogo />
      </Sequence>
      <Sequence from={s(ESCENAS.puntos[0])} durationInFrames={s(5)}>
        <EscenaPuntosMapa />
      </Sequence>
      <Sequence from={s(ESCENAS.beneficios[0])} durationInFrames={s(2.5)}>
        <EscenaBeneficios />
      </Sequence>
      <Sequence from={s(ESCENAS.cierre[0])} durationInFrames={s(5)}>
        <EscenaCierre />
      </Sequence>
      <Audio src={staticFile("lanzamiento/musica.wav")} />
    </AbsoluteFill>
  );
}

// --- Piezas comunes -----------------------------------------------------------

/** Halo dorado muy tenue que respira detrás de todo. */
function Brillo() {
  const f = useCurrentFrame();
  const o = 0.16 + 0.05 * Math.sin(f / 40);
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 38%, rgba(201,167,123,${o}) 0%, rgba(11,10,9,0) 55%)`,
      }}
    />
  );
}

/** Aparece con desenfoque y subida suave (estilo keynote); se va al final de la escena. */
function Aparece({
  desde = 0,
  hasta,
  children,
  style,
}: {
  desde?: number;
  hasta?: number;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f - s(desde), fps, config: { damping: 200 }, durationInFrames: 22 });
  const salida = hasta == null ? 1 : interpolate(f, [s(hasta) - 8, s(hasta)], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        opacity: p * salida,
        transform: `translateY(${(1 - p) * 36}px)`,
        filter: `blur(${(1 - p) * 14}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Centro({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <AbsoluteFill
      style={{ justifyContent: "center", alignItems: "center", textAlign: "center", padding: 90, ...style }}
    >
      {children}
    </AbsoluteFill>
  );
}

function Titulo({ children, tam = 118 }: { children: ReactNode; tam?: number }) {
  return (
    <div style={{ fontSize: tam, fontWeight: 700, letterSpacing: -3, lineHeight: 1.04 }}>{children}</div>
  );
}

function Etiqueta({ children }: { children: ReactNode }) {
  return (
    <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: 8, color: C.oro, textTransform: "uppercase" }}>
      {children}
    </div>
  );
}

function Subtitulo({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 44, color: C.gris, lineHeight: 1.3, marginTop: 34 }}>{children}</div>;
}

/** Símbolo de Handle: dos cuartos de círculo que se encuentran. */
function Simbolo({ union, tam = 260 }: { union: number; tam?: number }) {
  const sep = (1 - union) * 70;
  return (
    <svg width={tam} height={tam * 1.18} viewBox="0 0 100 118" style={{ overflow: "visible" }}>
      <path d={`M${-sep} ${-sep} H${68 - sep} A68 58 0 0 1 ${-sep} ${58 - sep} Z`} fill={C.crema} />
      <path d={`M${100 + sep} ${118 + sep} H${34 + sep} A66 60 0 0 1 ${100 + sep} ${58 + sep} Z`} fill={C.oro} />
    </svg>
  );
}

function Celular({ children, escala = 1 }: { children: ReactNode; escala?: number }) {
  return (
    <div
      style={{
        width: 560,
        height: 1000,
        borderRadius: 80,
        background: C.tarjeta,
        border: `3px solid ${C.borde}`,
        boxShadow: "0 60px 140px rgba(0,0,0,0.6)",
        padding: 48,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        transform: `scale(${escala})`,
      }}
    >
      <div style={{ width: 150, height: 14, borderRadius: 7, background: C.borde, marginBottom: 40 }} />
      {children}
    </div>
  );
}

/** QR decorativo (determinístico), solo para la animación. */
function QrFalso({ tam = 380, visible }: { tam?: number; visible: number }) {
  const n = 25;
  const celdas: ReactNode[] = [];
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 9301 + 49297) % 233280) / 233280);
  const esquina = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = azar();
      if (esquina(x, y)) continue;
      if (r > 0.52 && r < 0.52 + visible * 0.48)
        celdas.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#111" />);
    }
  const ojo = (x: number, y: number) => (
    <g key={`ojo-${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} fill="#111" />
      <rect x={x + 1} y={y + 1} width={5} height={5} fill="#fff" />
      <rect x={x + 2} y={y + 2} width={3} height={3} fill="#111" />
    </g>
  );
  return (
    <svg width={tam} height={tam} viewBox={`-2 -2 ${n + 4} ${n + 4}`} style={{ background: "#fff", borderRadius: 28 }}>
      {ojo(0, 0)}
      {ojo(n - 7, 0)}
      {ojo(0, n - 7)}
      {celdas}
    </svg>
  );
}

function Palomita({ tam = 44, color = C.verde }: { tam?: number; color?: string }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11" fill={color} />
      <path d="M7 12.5l3.2 3.2L17 9" stroke={C.fondo} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const pesos = (n: number) =>
  `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// --- Escenas ------------------------------------------------------------------

function EscenaLogo() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const union = spring({ frame: f - 10, fps, config: { damping: 18, mass: 1.2 }, durationInFrames: 50 });
  const palabra = interpolate(f, [s(2.4), s(3.4)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const sube = interpolate(f, [s(2.2), s(3.4)], [0, -150], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const salida = interpolate(f, [s(4.6), s(5)], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Centro style={{ opacity: salida }}>
      <div style={{ transform: `translateY(${sube}px)`, opacity: 1 - palabra }}>
        <Simbolo union={union} />
      </div>
      <Img
        src={staticFile("lanzamiento/handle-logo-dark.png")}
        style={{
          position: "absolute",
          width: 820,
          opacity: palabra,
          filter: `blur(${(1 - palabra) * 12}px)`,
          transform: `scale(${0.96 + palabra * 0.04})`,
        }}
      />
    </Centro>
  );
}

function EscenaPresentamos() {
  return (
    <Centro>
      <Aparece desde={0.1} hasta={5}>
        <Etiqueta>Presentamos</Etiqueta>
      </Aparece>
      <Aparece desde={0.6} hasta={5} style={{ marginTop: 44 }}>
        <Titulo>
          La terminal
          <br />
          de cobro que
          <br />
          cabe en tu
          <br />
          <span style={{ color: C.oro }}>celular.</span>
        </Titulo>
      </Aparece>
    </Centro>
  );
}

function EscenaCodi() {
  const f = useCurrentFrame();
  const qr = interpolate(f, [s(0.8), s(2)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pagado = f >= s(3.2);
  const pop = spring({ frame: f - s(3.2), fps: FPS_LANZAMIENTO, config: { damping: 12 } });
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <Aparece hasta={5} style={{ textAlign: "center" }}>
        <Titulo tam={104}>Cobra con CoDi.</Titulo>
        <Subtitulo>Un QR o una solicitud a su celular.</Subtitulo>
      </Aparece>
      <Aparece desde={0.4} hasta={5} style={{ marginTop: 20, marginBottom: -150 }}>
        <Celular escala={0.85}>
          <div style={{ fontSize: 40, color: C.gris }}>Cobrar</div>
          <div style={{ fontSize: 108, fontWeight: 700, letterSpacing: -2, margin: "8px 0 46px" }}>{pesos(250)}</div>
          {pagado ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 26, marginTop: 60, transform: `scale(${0.7 + pop * 0.3})` }}>
              <Palomita tam={190} />
              <div style={{ fontSize: 64, fontWeight: 700 }}>¡Pagado!</div>
            </div>
          ) : (
            <>
              <QrFalso visible={qr} />
              <div style={{ fontSize: 34, color: C.gris, marginTop: 36 }}>Esperando el pago…</div>
            </>
          )}
        </Celular>
      </Aparece>
    </AbsoluteFill>
  );
}

function EscenaCuentaDividida() {
  const f = useCurrentFrame();
  const personas = [
    { n: 1, pago: 2.6 },
    { n: 2, pago: 3.6 },
    { n: 3, pago: 4.8 },
  ];
  const pagados = personas.filter((p) => f >= s(p.pago)).length;
  const pagado = interpolate(f, personas.map((p) => s(p.pago)), [100, 200, 300], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const avance = f < s(personas[0]!.pago) ? 0 : pagado / 300;
  const completa = pagados === 3;
  const pop = spring({ frame: f - s(4.8), fps: FPS_LANZAMIENTO, config: { damping: 14 } });
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: "0 90px" }}>
      <Aparece hasta={7.5}>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <div style={{ fontSize: 32, fontWeight: 700, color: C.fondo, background: C.oro, borderRadius: 40, padding: "10px 30px", letterSpacing: 3 }}>
            NUEVO
          </div>
        </div>
        <div style={{ marginTop: 34, textAlign: "center" }}>
          <Titulo tam={112}>Cuenta dividida.</Titulo>
          <Subtitulo>
            Cada quien paga lo suyo.
            <br />
            La terminal suma sola.
          </Subtitulo>
        </div>
      </Aparece>
      <Aparece desde={1} hasta={7.5} style={{ marginTop: 80, width: 860 }}>
        <div style={{ background: C.tarjeta, border: `3px solid ${completa ? C.verde : C.borde}`, borderRadius: 52, padding: 52 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <div style={{ fontSize: 52, fontWeight: 700 }}>Mesa 4</div>
            <div style={{ fontSize: 38, color: C.gris }}>Total {pesos(300)}</div>
          </div>
          <div style={{ height: 22, borderRadius: 11, background: C.borde, marginTop: 34, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${avance * 100}%`, background: completa ? C.verde : C.oro, borderRadius: 11 }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 36, marginTop: 18, color: C.gris }}>
            <span>Pagado {pesos(f < s(personas[0]!.pago) ? 0 : pagado)}</span>
            <span>Falta {pesos(300 - (f < s(personas[0]!.pago) ? 0 : pagado))}</span>
          </div>
          <div style={{ marginTop: 34, display: "flex", flexDirection: "column", gap: 20 }}>
            {personas.map((p) => {
              const listo = f >= s(p.pago);
              return (
                <div key={p.n} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "26px 30px", borderRadius: 28, border: `2px solid ${C.borde}` }}>
                  <span style={{ fontSize: 42 }}>Persona {p.n}</span>
                  {listo ? (
                    <span style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 38, color: C.verde, fontWeight: 600 }}>
                      <Palomita tam={44} /> Pagó
                    </span>
                  ) : (
                    <span style={{ fontSize: 38, color: C.gris }}>Falta {pesos(100)}</span>
                  )}
                </div>
              );
            })}
          </div>
          {completa && (
            <div style={{ textAlign: "center", fontSize: 46, fontWeight: 700, color: C.verde, marginTop: 34, transform: `scale(${0.8 + pop * 0.2})` }}>
              ¡Cuenta completa!
            </div>
          )}
        </div>
      </Aparece>
    </AbsoluteFill>
  );
}

function EscenaCatalogo() {
  const f = useCurrentFrame();
  const productos = [
    ["Taco de pastor", 25],
    ["Gringa", 55],
    ["Refresco", 30],
    ["Agua de horchata", 20],
    ["Quesadilla", 35],
    ["Café de olla", 22],
  ] as const;
  const toques = [1.4, 2.0, 2.6, 3.1];
  const total = toques.reduce((t, x, i) => (f >= s(x) ? t + productos[i]![1] : t), 0);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: "0 90px" }}>
      <Aparece hasta={5} style={{ textAlign: "center" }}>
        <Titulo tam={110}>
          Tu catálogo,
          <br />a un toque.
        </Titulo>
        <Subtitulo>Productos y precios listos en la caja.</Subtitulo>
      </Aparece>
      <Aparece desde={0.6} hasta={5} style={{ marginTop: 90, width: 900 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          {productos.map(([nombre, precio], i) => {
            const toque = toques[i];
            const activo = toque != null && f >= s(toque);
            const pulso = toque != null ? interpolate(f, [s(toque), s(toque) + 4, s(toque) + 10], [1, 0.94, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
            return (
              <div key={nombre} style={{ padding: "34px 34px", borderRadius: 32, background: activo ? "rgba(201,167,123,0.16)" : C.tarjeta, border: `2px solid ${activo ? C.oro : C.borde}`, transform: `scale(${pulso})` }}>
                <div style={{ fontSize: 40, fontWeight: 600 }}>{nombre}</div>
                <div style={{ fontSize: 34, color: C.gris, marginTop: 8 }}>{pesos(precio)}</div>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 46, fontSize: 52, fontWeight: 700 }}>
          <span>Total</span>
          <span style={{ color: C.oro }}>{pesos(total)}</span>
        </div>
      </Aparece>
    </AbsoluteFill>
  );
}

function EscenaPuntosMapa() {
  const f = useCurrentFrame();
  const puntos = Math.round(interpolate(f, [s(0.6), s(1.8)], [0, 12], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const pines = [
    [180, 140], [420, 90], [640, 220], [300, 330], [520, 420], [760, 360], [140, 470],
  ];
  return (
    <AbsoluteFill>
      <Sequence durationInFrames={s(2.5)}>
        <Centro>
          <Aparece hasta={2.5}>
            <Etiqueta>Lealtad</Etiqueta>
            <div style={{ fontSize: 260, fontWeight: 700, letterSpacing: -8, color: C.oro, marginTop: 30 }}>+{puntos}</div>
            <Titulo tam={92}>puntos que hacen volver.</Titulo>
          </Aparece>
        </Centro>
      </Sequence>
      <Sequence from={s(2.5)} durationInFrames={s(2.5)}>
        <Centro>
          <Aparece hasta={2.5}>
            <Titulo tam={100}>
              En el mapa
              <br />
              de tu colonia.
            </Titulo>
          </Aparece>
          <Aparece desde={0.3} hasta={2.5} style={{ marginTop: 80 }}>
            <svg width={900} height={560} viewBox="0 0 900 560">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <line key={`h${i}`} x1={0} x2={900} y1={i * 110 + 20} y2={i * 110 - 30} stroke={C.borde} strokeWidth={6} />
              ))}
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <line key={`v${i}`} y1={0} y2={560} x1={i * 150 + 30} x2={i * 150 - 40} stroke={C.borde} strokeWidth={6} />
              ))}
              {pines.map(([x, y], i) => {
                const p = spring({ frame: f - s(2.8) - i * 3, fps: FPS_LANZAMIENTO, config: { damping: 10 } });
                return <circle key={i} cx={x} cy={y} r={20 * p} fill={i === 4 ? C.oro : C.crema} opacity={i === 4 ? 1 : 0.7} />;
              })}
            </svg>
          </Aparece>
        </Centro>
      </Sequence>
    </AbsoluteFill>
  );
}

function EscenaBeneficios() {
  const lineas = ["Sin terminal.", "Sin comisiones de tarjeta.", "Se concilia solo."];
  return (
    <Centro>
      {lineas.map((l, i) => (
        <Aparece key={l} desde={i * 0.55} hasta={2.5} style={{ marginTop: i ? 26 : 0 }}>
          <Titulo tam={i === 2 ? 92 : 74}>
            <span style={{ color: i === 2 ? C.oro : C.crema }}>{l}</span>
          </Titulo>
        </Aparece>
      ))}
    </Centro>
  );
}

function EscenaCierre() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f, fps, config: { damping: 200 }, durationInFrames: 26 });
  const salida = interpolate(f, [s(4.2), s(5)], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Centro style={{ opacity: salida }}>
      <Img
        src={staticFile("lanzamiento/handle-logo-dark.png")}
        style={{ width: 860, opacity: p, filter: `blur(${(1 - p) * 16}px)`, transform: `scale(${0.94 + p * 0.06})` }}
      />
      <Aparece desde={0.9} style={{ marginTop: 90 }}>
        <div style={{ fontSize: 50, color: C.gris }}>El cobro de tu changarro, en tu mano.</div>
      </Aparece>
      <Aparece desde={1.6} style={{ marginTop: 60 }}>
        <div style={{ fontSize: 44, fontWeight: 600, color: C.fondo, background: C.crema, borderRadius: 60, padding: "24px 60px" }}>
          Disponible hoy
        </div>
      </Aparece>
    </Centro>
  );
}
