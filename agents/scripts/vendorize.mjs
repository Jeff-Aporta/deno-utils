// agents/scripts/vendorize.mjs — copia el módulo de deno-utils al repo del consumidor y anota el pin.
//
//   node agents/scripts/vendorize.mjs <carpeta-consumidor> <sha40> [modulo[,modulo...]]
//
// Deja en el consumidor:
//   vendor/deno-utils/<modulo>/...        (la copia del módulo)
//   vendor/deno-utils/vendor.json          (repo + sha + módulos + fecha del pin)
//
// El manifiesto se MERGEA: si el consumidor ya tenía otros módulos vendorizados, se quedan (y el pin es el
// del commit nuevo para todos).
//
// El script NO inventa nada: si el SHA no existe en el repo, no copia y avisa.
// Los módulos que son un ALIAS de una ruta renombrada (las carpetas `ia-gratis/`, `reintentos/`, `ficheros/` y
// `telegram/`) siguen funcionando: también se copian, y con ellos el módulo del que delegan.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const RAIZ = join(fileURLToPath(import.meta.url), "..", "..", "..");
const REPO = "Jeff-Aporta/deno-utils";

/** Los ficheros de un módulo (recursivo, solo .mjs/.js/.ts/.json). */
export function filesOf(dir) {
  const salida = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      salida.push(...filesOf(p));
      continue;
    }
    if (/\.(mjs|js|ts|json)$/.test(e.name)) salida.push(p);
  }
  return salida;
}

/** Los imports relativos de un fichero (los que apuntan a otro fichero de este repo). */
export function relativeImports(text) {
  const out = [];
  const re = /(?:from|import)\s*['"](\.[^'"]+)['"]/g;
  let m;
  while ((m = re.exec(text)) !== null) out.push(m[1]);
  return out;
}

/**
 * Vendoriza uno o varios módulos en el consumidor (y MERGEA el manifiesto: los módulos que ya estaban
 * vendorizados se quedan; el pin es el del commit nuevo para todos).
 * @param {string} consumer Carpeta del repo del consumidor.
 * @param {string} sha40 SHA del commit de deno-utils.
 * @param {string|string[]} [modules='free-ai'] Un módulo o varios (separados por comas).
 */
export function vendorize(consumer, sha40, modules = "free-ai") {
  if (!existsSync(consumer)) throw new Error(`the consumer does not exist: ${consumer}`);
  if (!/^[0-9a-f]{40}$/.test(String(sha40))) throw new Error(`the pin must be a SHA of 40 characters: ${sha40}`);

  const lista = (Array.isArray(modules) ? modules : String(modules).split(","))
    .map((m) => String(m).trim())
    .filter(Boolean);
  if (!lista.length) throw new Error("there is no module to vendor");
  for (const modulo of lista) {
    if (!existsSync(join(RAIZ, modulo))) throw new Error(`the module does not exist in deno-utils: ${modulo}`);
  }

  // El SHA tiene que existir de verdad (nunca un pin inventado).
  try {
    execFileSync("git", ["-C", RAIZ, "cat-file", "-e", `${sha40}^{commit}`], { stdio: "ignore" });
  } catch {
    throw new Error(`the SHA ${sha40} does not exist in the repo: nothing is copied`);
  }

  const destino = join(consumer, "vendor", "deno-utils");
  const copiados = new Set();

  /** Copia un fichero al vendor (guardando su ruta dentro del repo). */
  const copiar = (origen) => {
    const rel = relative(RAIZ, origen).split("\\").join("/");
    const destinoFichero = join(destino, rel);
    if (copiados.has(rel)) return;
    mkdirSync(dirname(destinoFichero), { recursive: true });
    copyFileSync(origen, destinoFichero);
    copiados.add(rel);
  };

  // Las dependencias viajan con el módulo: uno que delega en otro (las carpetas alias) lo necesita.
  // Y son TRANSITIVAS: el shim `ia-gratis/mod.mjs` delega en `free-ai/mod.mjs`, que a su vez importa
  // `./keys.mjs` y `./state.mjs`: si solo se copian las directas, el consumidor se queda sin el módulo real.
  const pendientes = lista.map((modulo) => join(RAIZ, modulo));
  while (pendientes.length) {
    const actual = pendientes.pop();
    if (!existsSync(actual)) continue;
    if (copiados.has(relative(RAIZ, actual).split("\\").join("/"))) continue;
    if (statSync(actual).isDirectory()) {
      for (const f of filesOf(actual)) pendientes.push(f);
      continue;
    }
    copiar(actual);
    // Los imports relativos que salen del módulo se copian también (son sus dependencias).
    let texto = "";
    try {
      texto = readFileSync(actual, "utf8");
    } catch {
      continue;
    }
    for (const spec of relativeImports(texto)) {
      const dep = join(dirname(actual), spec);
      if (existsSync(dep)) pendientes.push(dep);
    }
  }

  // El manifiesto se MERGEA: los módulos que ya estaban vendorizados se quedan (con sus ficheros).
  let previo = null;
  try {
    previo = JSON.parse(readFileSync(join(destino, "vendor.json"), "utf8"));
  } catch {
    previo = null;
  }
  const modulosPrevios = previo?.modules ?? previo?.modulos ?? (previo?.module ? [previo.module] : []);
  const ficherosPrevios = Array.isArray(previo?.files) ? previo.files : Array.isArray(previo?.ficheros) ? previo.ficheros : [];
  const modulosFinales = [...new Set([...modulosPrevios, ...lista])].sort();
  const files = [...new Set([...ficherosPrevios, ...copiados])].sort();
  const actualizado = new Date().toISOString().slice(0, 10);
  const manifest = {
    repo: REPO,
    sha: sha40,
    modules: modulosFinales,
    updated: actualizado,
    files,
    // Alias de las claves viejas (duran dos olas): los consumidores que aún las leen siguen funcionando.
    modulos: modulosFinales,
    actualizado,
    ficheros: files,
  };
  writeFileSync(join(destino, "vendor.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

/** Alias de `vendorize` (deprecated). */
export const vendorizar = vendorize;
/** Alias de `filesOf` (deprecated). */
export const ficherosDe = filesOf;

// Solo si se ejecuta directamente.
if (typeof process !== "undefined" && process.argv?.[1] && /vendorize\.mjs$/.test(process.argv[1])) {
  const [consumer, sha, modules] = process.argv.slice(2);
  try {
    const m = vendorize(consumer, sha, modules);
    console.log(`✔ vendorizado ${m.modules.join(", ")}@${m.sha} en ${consumer}/vendor/deno-utils (${m.files.length} ficheros)`);
  } catch (e) {
    console.error("✖ " + e.message);
    process.exitCode = 1;
  }
}
