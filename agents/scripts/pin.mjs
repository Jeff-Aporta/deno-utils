// agents/scripts/pin.mjs — el SHA que se está usando ahora, y el que hay en cada consumidor.
//
//   node agents/scripts/pin.mjs            → el pin de este repo
//   node agents/scripts/pin.mjs --consumers <folder> [...]  → el pin de cada consumidor
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const RAIZ = join(fileURLToPath(import.meta.url), "..", "..", "..");

/** El SHA del HEAD de este repo. */
export function currentSha() {
  return execFileSync("git", ["-C", RAIZ, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
}

/** El pin declarado en un consumidor (vendor/deno-utils/vendor.json). */
export function pinOf(consumer) {
  const manifest = join(consumer, "vendor", "deno-utils", "vendor.json");
  if (!existsSync(manifest)) return null;
  try {
    return JSON.parse(readFileSync(manifest, "utf8"));
  } catch {
    return null;
  }
}

/** El pin de varios consumidores, con la diferencia respecto al actual. */
export function pinsOf(consumers) {
  const actual = currentSha();
  return consumers.map((c) => {
    const p = pinOf(c);
    return {
      consumer: c,
      sha: p?.sha ?? null,
      upToDate: p?.sha === actual,
      behind: p?.sha ? actual.slice(0, 8) + " vs " + p.sha.slice(0, 8) : "not vendored",
    };
  });
}

/** Alias de `currentSha` (deprecated). */
export const shaActual = currentSha;
/** Alias de `pinOf` (deprecated). */
export const pinDe = pinOf;
/** Alias de `pinsOf` (deprecated). */
export const pinesDe = pinsOf;

// Solo si se ejecuta directamente.
if (typeof process !== "undefined" && process.argv?.[1] && /pin\.mjs$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  // `--consumidores` es el nombre viejo (deprecated): sigue funcionando.
  const i = args.findIndex((a) => a === "--consumers" || a === "--consumidores");
  if (i >= 0) {
    for (const c of args.slice(i + 1)) {
      const p = pinsOf([c])[0];
      console.log(`${p.upToDate ? "✔" : "✖"} ${p.consumer}: ${p.sha ?? "sin pin"} (${p.behind})`);
    }
  } else {
    console.log(currentSha());
  }
}
