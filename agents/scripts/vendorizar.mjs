// agents/scripts/vendorizar.mjs — copia el módulo de deno-utils al repo del consumidor y anota el pin.
//
//   node agents/scripts/vendorizar.mjs <carpeta-consumidor> <sha40> [modulo[,modulo...]]
//
// Deja en el consumidor:
//   vendor/deno-utils/<modulo>/...        (la copia del módulo)
//   vendor/deno-utils/vendor.json          (repo + sha + módulos + fecha del pin)
//
// El manifiesto se MERGEA: si el consumidor ya tenía otros módulos vendorizados, se quedan (y el pin es el
// del commit nuevo para todos).
//
// El script NO inventa nada: si el SHA no existe en el repo, no copia y avisa.
import { existsSync, mkdirSync, copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const RAIZ = join(fileURLToPath(import.meta.url), '..', '..', '..');
const REPO = 'Jeff-Aporta/deno-utils';

/** Los ficheros de un módulo (recursivo, solo .mjs/.js/.ts/.json). */
export function ficherosDe(dir) {
  const salida = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { salida.push(...ficherosDe(p)); continue; }
    if (/\.(mjs|js|ts|json)$/.test(e.name)) salida.push(p);
  }
  return salida;
}

/**
 * Vendoriza uno o varios módulos en el consumidor (y MERGEA el manifiesto: los módulos que ya estaban
 * vendorizados se quedan; el pin es el del commit nuevo para todos).
 * @param {string} consumidor Carpeta del repo del consumidor.
 * @param {string} sha40 SHA del commit de deno-utils.
 * @param {string|string[]} [modulos='ia-gratis'] Un módulo o varios (separados por comas).
 */
export function vendorizar(consumidor, sha40, modulos = 'ia-gratis') {
  if (!existsSync(consumidor)) throw new Error(`no existe el consumidor: ${consumidor}`);
  if (!/^[0-9a-f]{40}$/.test(String(sha40))) throw new Error(`el pin debe ser un SHA de 40 caracteres: ${sha40}`);

  const lista = (Array.isArray(modulos) ? modulos : String(modulos).split(','))
    .map((m) => String(m).trim())
    .filter(Boolean);
  if (!lista.length) throw new Error('no hay ningún módulo que vendorizar');
  for (const modulo of lista) {
    if (!existsSync(join(RAIZ, modulo))) throw new Error(`no existe el módulo en deno-utils: ${modulo}`);
  }

  // El SHA tiene que existir de verdad (nunca un pin inventado).
  try {
    execFileSync('git', ['-C', RAIZ, 'cat-file', '-e', `${sha40}^{commit}`], { stdio: 'ignore' });
  } catch {
    throw new Error(`el SHA ${sha40} no existe en el repo: no se copia nada`);
  }

  const destino = join(consumidor, 'vendor', 'deno-utils');
  const copiados = new Set();
  for (const modulo of lista) {
    const origen = join(RAIZ, modulo);
    mkdirSync(join(destino, modulo), { recursive: true });
    for (const f of ficherosDe(origen)) {
      const rel = relative(origen, f);
      const destinoFichero = join(destino, modulo, rel);
      mkdirSync(dirname(destinoFichero), { recursive: true });
      copyFileSync(f, destinoFichero);
      copiados.add(relative(destino, destinoFichero).split('\\').join('/'));
    }
  }

  // El manifiesto se MERGEA: los módulos que ya estaban vendorizados se quedan (con sus ficheros).
  let previo = null;
  try { previo = JSON.parse(readFileSync(join(destino, 'vendor.json'), 'utf8')); } catch { previo = null; }
  const modulosPrevios = previo?.modulos ?? (previo?.modulo ? [previo.modulo] : []);
  const ficherosPrevios = Array.isArray(previo?.ficheros) ? previo.ficheros : [];
  const manifest = {
    repo: REPO,
    sha: sha40,
    modulos: [...new Set([...modulosPrevios, ...lista])].sort(),
    actualizado: new Date().toISOString().slice(0, 10),
    ficheros: [...new Set([...ficherosPrevios, ...copiados])].sort(),
  };
  writeFileSync(join(destino, 'vendor.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

// Solo si se ejecuta directamente.
if (typeof process !== 'undefined' && process.argv?.[1] && /vendorizar\.mjs$/.test(process.argv[1])) {
  const [consumidor, sha, modulos] = process.argv.slice(2);
  try {
    const m = vendorizar(consumidor, sha, modulos);
    console.log(`✔ vendorizado ${m.modulos.join(', ')}@${m.sha} en ${consumidor}/vendor/deno-utils (${m.ficheros.length} ficheros)`);
  } catch (e) {
    console.error('✖ ' + e.message);
    process.exitCode = 1;
  }
}
