"""Música original para el video de lanzamiento de Handle Peyments (40 s, 96 BPM).

Todo se sintetiza aquí (sin muestras ni pistas de terceros), así que se puede usar en
redes sin problemas de derechos. Estructura de 16 compases de 2.5 s que coincide con
los cortes del video (src/lanzamiento/guion.ts):

  0–5 s    pad suave (intro del logo)
  5–30 s   entra el pulso: bombo suave, arpegio y bajo
  30–35 s  subida (riser) hacia el cierre
  35–40 s  acorde final y desvanecido

Uso: python -I musica.py <salida.wav>
"""
import sys

import numpy as np
from scipy.io import wavfile

SR = 48_000
np.random.seed(7)  # misma pista en cada corrida
BPM = 96
BEAT = 60 / BPM          # 0.625 s
COMPAS = 4 * BEAT        # 2.5 s
DURACION = 40.0
N = int(SR * DURACION)
t = np.arange(N) / SR


def nota(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def envolvente(n: int, ataque: float, caida: float) -> np.ndarray:
    a = max(1, int(ataque * SR))
    env = np.ones(n)
    env[:a] = np.linspace(0, 1, a)
    env *= np.exp(-np.arange(n) / SR / max(caida, 1e-3))
    return env


# Progresión: Cmaj9 → Am9 → Fmaj7(#11) → G6sus, un acorde por compás.
ACORDES = [
    [48, 55, 59, 62, 64],   # C  G  B  D  E
    [45, 52, 55, 59, 60],   # A  E  G  B  C
    [41, 48, 52, 57, 59],   # F  C  E  A  B
    [43, 50, 55, 57, 62],   # G  D  G  A  D
]

izq = np.zeros(N)
der = np.zeros(N)


def sumar(señal: np.ndarray, inicio: float, paneo: float = 0.0, gan: float = 1.0):
    i = int(inicio * SR)
    if i >= N:
        return
    s = señal[: N - i] * gan
    izq[i : i + len(s)] += s * np.sqrt((1 - paneo) / 2)
    der[i : i + len(s)] += s * np.sqrt((1 + paneo) / 2)


# 1) Pad: osciladores ligeramente desafinados, ataque lento.
for compas in range(16):
    acorde = ACORDES[compas % 4]
    inicio = compas * COMPAS
    largo = int((COMPAS + 1.2) * SR)
    tt = np.arange(largo) / SR
    pad = np.zeros(largo)
    for m in acorde:
        f = nota(m + 12)
        for d in (-0.08, 0.0, 0.07):
            pad += np.sin(2 * np.pi * f * (1 + d / 100) * tt + np.random.rand() * 6)
    env = np.minimum(1, tt / 0.9) * np.minimum(1, np.maximum(0, (largo / SR - tt) / 1.1))
    gan = 0.018 if compas < 2 else 0.014
    if compas >= 14:
        gan = 0.022
    sumar(pad * env, inicio, paneo=0.0, gan=gan)


# 2) Bombo suave (sub) en los tiempos 1 y 3, de 5 s a 30 s.
def bombo() -> np.ndarray:
    n = int(0.45 * SR)
    tt = np.arange(n) / SR
    f = 52 + 70 * np.exp(-tt * 28)
    fase = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(fase) * np.exp(-tt * 7)


for b in range(int(5 / BEAT), int(30 / BEAT)):
    if b % 4 in (0, 2):
        sumar(bombo(), b * BEAT, gan=0.55)


# 3) Tic suave (como un "click" de interfaz) en contratiempos.
def tic() -> np.ndarray:
    n = int(0.06 * SR)
    ruido = np.random.randn(n)
    ruido = np.convolve(ruido, [1, -1], mode="same")  # filtro pasa-altos sencillo
    return ruido * np.exp(-np.arange(n) / SR * 90)


for b in range(int(10 / BEAT), int(30 / BEAT)):
    sumar(tic(), b * BEAT + BEAT / 2, paneo=0.3 if b % 2 else -0.3, gan=0.05)


# 4) Arpegio tipo "pluck" en corcheas, de 5 s a 35 s.
def pluck(f: float, largo: float = 0.5) -> np.ndarray:
    n = int(largo * SR)
    tt = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * tt) + 0.35 * np.sin(2 * np.pi * 2 * f * tt) + 0.1 * np.sin(2 * np.pi * 3 * f * tt)
    return s * envolvente(n, 0.003, 0.16)


patron = [0, 2, 4, 3, 1, 3, 4, 2]
for c in range(2, 14):  # 5–35 s
    acorde = ACORDES[c % 4]
    for k in range(8):
        m = acorde[patron[k] % len(acorde)] + 24
        inicio = c * COMPAS + k * BEAT / 2
        sumar(pluck(nota(m)), inicio, paneo=-0.4 if k % 2 else 0.4, gan=0.06)
        # eco sutil
        sumar(pluck(nota(m)), inicio + BEAT * 0.75, paneo=0.6 if k % 2 else -0.6, gan=0.02)


# 5) Bajo: fundamental del acorde en negras, de 10 s a 30 s.
for c in range(4, 12):
    f = nota(ACORDES[c % 4][0] - 12)
    for k in range(4):
        n = int(BEAT * 0.9 * SR)
        tt = np.arange(n) / SR
        s = np.sin(2 * np.pi * f * tt) * envolvente(n, 0.01, 0.35)
        sumar(s, c * COMPAS + k * BEAT, gan=0.16)


# 6) Subida de 30 a 35 s: ruido filtrado que crece y un tono ascendente.
n = int(5 * SR)
tt = np.arange(n) / SR
ruido = np.random.randn(n)
k = np.ones(40) / 40
ruido = ruido - np.convolve(ruido, k, mode="same")
riser = ruido * (tt / 5) ** 2 * 0.16
riser += np.sin(2 * np.pi * np.cumsum(220 + 440 * (tt / 5) ** 2) / SR) * (tt / 5) ** 2 * 0.09
sumar(riser, 30.0)

# 7) Golpe final en 35 s: acorde de Cmaj9 abierto con campana.
final_n = int(5 * SR)
tt = np.arange(final_n) / SR
campana = np.zeros(final_n)
for m in [60, 64, 67, 71, 74, 79]:
    f = nota(m)
    campana += (np.sin(2 * np.pi * f * tt) + 0.4 * np.sin(2 * np.pi * 2.76 * f * tt) * np.exp(-tt * 3))
sumar(campana * envolvente(final_n, 0.004, 1.8), 35.0, gan=0.035)
sumar(bombo(), 35.0, gan=0.7)

# Reverb sencilla (retardos múltiples) para dar espacio.
def reverb(x: np.ndarray) -> np.ndarray:
    salida = x.copy()
    for retardo, gan in [(0.031, 0.32), (0.047, 0.27), (0.071, 0.22), (0.113, 0.17), (0.173, 0.12), (0.251, 0.08)]:
        d = int(retardo * SR)
        salida[d:] += x[:-d] * gan
    return salida


izq, der = reverb(izq), reverb(der)

# Desvanecidos y normalización.
fade_in = np.minimum(1, t / 1.0)
fade_out = np.clip((DURACION - t) / 3.0, 0, 1)
izq *= fade_in * fade_out
der *= fade_in * fade_out
pico = max(np.abs(izq).max(), np.abs(der).max())
estereo = np.stack([izq, der], axis=1) / pico * 0.89  # ~ -1 dBFS

wavfile.write(sys.argv[1], SR, (estereo * 32767).astype(np.int16))
print(f"Listo: {sys.argv[1]} ({DURACION:.0f} s, {SR} Hz, estéreo)")
