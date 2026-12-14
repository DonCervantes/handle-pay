// Guion del video de lanzamiento (segundos). Cada corte cae en un compás de la música
// (96 BPM → 2.5 s por compás; ver lanzamiento/musica.py).
export const FPS_LANZAMIENTO = 30;
export const DURACION_LANZAMIENTO = 40;

export const ESCENAS = {
  logo: [0, 5],
  presentamos: [5, 10],
  codi: [10, 15],
  dividida: [15, 22.5],
  catalogo: [22.5, 27.5],
  puntos: [27.5, 32.5],
  beneficios: [32.5, 35],
  cierre: [35, 40],
} as const satisfies Record<string, readonly [number, number]>;

/** Segundos → cuadros. */
export const s = (segundos: number) => Math.round(segundos * FPS_LANZAMIENTO);
