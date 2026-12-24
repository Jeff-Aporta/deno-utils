// free-ai/cli.mjs — el CLI del módulo (Node y Deno).
//   node free-ai/cli.mjs probe                  → una llamada mínima por cada (llave, proveedor)
//   node free-ai/cli.mjs transcribe <archivo> [--lang es]
// Las llaves salen del entorno y de los ficheros que declare el consumidor (FREE_AI_FILES o IA_GRATIS_ARCHIVOS).
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { keys, routes, sttRoutes } from "./keys.mjs";
import { completeFree, modelChain, transcribeFree } from "./mod.mjs";

/** El tipo MIME según la extensión del audio (Groq mira el nombre, no solo el mime). */
export const AUDIO_TYPES = {
  ogg: "audio/ogg",
  oga: "audio/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  webm: "audio/webm",
  aac: "audio/aac",
  flac: "audio/flac",
};

/** Una llamada mínima por cada llave (para ver qué llave responde y cuál está caída).
 * @param {string} [options.idioma] Alias de `language` (deprecated; se retira tras la Ola 5).
 */
export async function probe(options = {}) {
  const { groq, openrouter } = keys(options);
  console.log(`llaves: groq ${groq.length} · openrouter ${openrouter.length}`);
  const seen = new Set();
  for (const p of routes(options)) {
    if (seen.has(p.key)) continue;
    seen.add(p.key);
    const t = Date.now();
    try {
      const r = await fetch(p.url, {
        method: "POST",
        headers: { authorization: "Bearer " + p.key, "content-type": "application/json" },
        body: JSON.stringify({ model: p.modelo, messages: [{ role: "user", content: 'Responde solo {"ok":true}' }], max_tokens: 400 }),
        signal: AbortSignal.timeout(60000),
      });
      const j = await r.json();
      console.log(
        j?.error ? "✖" : "✔",
        `${p.prov}:${String(p.key).slice(-6)}`,
        p.modelo,
        r.status,
        j?.error?.message?.slice(0, 80) ?? String(j?.choices?.[0]?.message?.content ?? "").slice(0, 40),
        Date.now() - t + "ms",
      );
    } catch (e) {
      console.log("✖", `${p.prov}:${String(p.key).slice(-6)}`, e.message);
    }
  }
  return { groq, openrouter };
}

/** Transcribe un fichero de audio.
 * @param {string} [options.nombre] Alias de `name` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.idioma] Alias de `language` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.tipo] Alias de `type` (deprecated; se retira tras la Ola 5).
 */
export async function transcribeFile(file, options = {}) {
  const ext = extname(file).slice(1).toLowerCase();
  const r = await transcribeFree(readFileSync(file), {
    name: basename(file),
    language: options.language ?? options.idioma ?? "",
    type: AUDIO_TYPES[ext] ?? "application/octet-stream",
    ...options,
  });
  return r;
}

/** La hora (HH:MM) de una fecha. */
function horaDe(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * La CADENA de los modelos de OpenRouter: los diez, en orden, con su estado.
 * Es lo que se ve en el panel del 4399: quién está disponible y quién está en pausa y hasta cuándo.
 * @param {object} [options] `{ state }` o `{ statePath }`.
 * @returns {object[]} La cadena (un objeto por modelo).
 */
export function chain(options = {}) {
  const rows = modelChain(options);
  rows.forEach((fila, i) => {
    const estado = fila.estado === "pausa"
      ? `en pausa hasta ${horaDe(fila.hasta)} · ${fila.fallos} fallo${fila.fallos === 1 ? "" : "s"} seguido${fila.fallos === 1 ? "" : "s"}`
      : "disponible";
    const ultimo = fila.ultimoAcierto ? ` · último acierto ${horaDe(fila.ultimoAcierto)}` : "";
    console.log(`${String(i + 1).padStart(2, " ")}. ${fila.modelo} — ${estado}${ultimo}`);
  });
  return rows;
}

/** El CLI: `probe` | `transcribe <archivo>` (los comandos viejos en español siguen valiendo, dos olas). */
export async function main(argv = []) {
  const order = argv[0];
  if (order === "probe" || order === "probar") {
    await probe();
    return 0;
  }
  if (order === "chain" || order === "cadena") {
    chain();
    return 0;
  }
  if (order === "transcribe" || order === "transcribir") {
    const file = argv[1];
    if (!file) {
      console.error("uso: ... transcribe <archivo> [--lang es]");
      return 2;
    }
    // `--idioma` es el nombre viejo (deprecated): sigue funcionando.
    const i = argv.findIndex((a) => a === "--lang" || a === "--idioma");
    const r = await transcribeFile(file, { language: i > 0 ? argv[i + 1] : "" });
    console.log(JSON.stringify(r));
    return 0;
  }
  console.error("uso: ... probe | chain | transcribe <archivo> [--lang es]");
  return 2;
}

/** ¿Este fichero es el que se está ejecutando directamente? (no cuando se importa). */
function isDirectRun() {
  try {
    const arg = process?.argv?.[1];
    if (!arg) return false;
    return import.meta.url === pathToFileURL(arg).href;
  } catch {
    return false;
  }
}

// Solo si se ejecuta directamente (no cuando se importa).
if (isDirectRun()) {
  process.exitCode = await main(process.argv.slice(2));
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `AUDIO_TYPES` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TIPOS_AUDIO = AUDIO_TYPES;
/** @deprecated Renombrado a `probe` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const probar = probe;
/** @deprecated Renombrado a `transcribeFile` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const transcribirFichero = transcribeFile;
