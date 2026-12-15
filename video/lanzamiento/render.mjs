#!/usr/bin/env node
// Renderiza el video de lanzamiento para historias de Instagram (1080×1920, 40 s, H.264 + AAC).
//
//   node lanzamiento/render.mjs                # → out/handle-lanzamiento-story.mp4
//   node lanzamiento/render.mjs --frames 0-149 # solo un tramo
//   node lanzamiento/render.mjs --cuadro 500   # un cuadro fijo → out/cuadro-500.png
//
// Prepara public/lanzamiento: copia el logo crema de la app y genera la música original
// con musica.py (requiere Python con numpy y scipy).
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR_VIDEO = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLICO = join(DIR_VIDEO, "public", "lanzamiento");
const OUT = join(DIR_VIDEO, "out");
mkdirSync(PUBLICO, { recursive: true });
mkdirSync(OUT, { recursive: true });

copyFileSync(join(DIR_VIDEO, "..", "public", "handle-logo-dark.png"), join(PUBLICO, "handle-logo-dark.png"));
const musica = join(PUBLICO, "musica.wav");
if (!existsSync(musica)) {
  const py = spawnSync("python", ["-I", join(DIR_VIDEO, "lanzamiento", "musica.py"), musica], { stdio: "inherit" });
  if (py.status !== 0) process.exit(py.status ?? 1);
}

const args = process.argv.slice(2);
const valor = (b) => {
  const i = args.indexOf(`--${b}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const cuadro = valor("cuadro");
const frames = valor("frames");
const comun = ["--timeout=120000"];
const cmd = cuadro
  ? ["remotion", "still", "src/index.ts", "Lanzamiento", join(OUT, `cuadro-${cuadro}.png`), `--frame=${cuadro}`, ...comun]
  : [
      "remotion",
      "render",
      "src/index.ts",
      "Lanzamiento",
      join(OUT, "handle-lanzamiento-story.mp4"),
      "--codec=h264",
      "--audio-codec=aac",
      "--crf=18",
      ...(frames ? [`--frames=${frames}`] : []),
      ...comun,
    ];
const r = spawnSync("npx", cmd, { cwd: DIR_VIDEO, stdio: "inherit", shell: process.platform === "win32" });
process.exit(r.status ?? 1);
