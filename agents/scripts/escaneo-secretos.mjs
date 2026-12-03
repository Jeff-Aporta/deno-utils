// agents/scripts/escaneo-secretos.mjs — la prueba obligatoria ANTES de cada push.
//
// deno-utils es PÚBLICO: en el repo no puede haber llaves, IPs, hosts, usuarios del sistema
// ni rutas de secretos. Este script mira TODO el repo (menos .git y node_modules) y falla si
// encuentra algo de eso.
//
//   deno task escaneo
//   node agents/scripts/escaneo-secretos.mjs
//
// Sale con código 1 si encuentra algo, con 0 si el repo está limpio.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(fileURLToPath(import.meta.url), '..', '..', '..');
const IGNORAR_DIRS = new Set(['.git', 'node_modules', '.deno', '.serena', '.codebase-memory', 'vendor']);
const IGNORAR_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.ico', '.webp', '.mp3', '.ogg', '.mp4', '.zip', '.pdf', '.woff', '.woff2']);

/** Los patrones prohibidos: cada uno dice qué encuentra. */
const PATRONES = [
  { nombre: 'llave de OpenAI', re: /\bsk-[A-Za-z0-9_-]{16,}/g },
  { nombre: 'llave de Groq', re: /\bgsk_[A-Za-z0-9]{20,}/g },
  { nombre: 'llave de Anthropic', re: /\bsk-ant-[A-Za-z0-9_-]{16,}/g },
  { nombre: 'llave de Google', re: /\bAIza[0-9A-Za-z_-]{20,}/g },
  { nombre: 'token de GitHub', re: /\bgh[pousr]_[A-Za-z0-9]{20,}/g },
  { nombre: 'token de Telegram', re: /\b\d{8,10}:[A-Za-z0-9_-]{30,}/g },
  { nombre: 'clave privada', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { nombre: 'IP pública', re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
  { nombre: 'URL con credenciales', re: /\bhttps?:\/\/[^\s/@:]+:[^\s/@]+@/g },
  { nombre: 'ruta absoluta de Windows', re: /\b[A-Za-z]:[\\/](?:Users|Dev|VPS)[\\/]/g },
  { nombre: 'ruta de home del sistema', re: /\/root\/|\/home\/[a-z][a-z0-9_-]*\//g },
  { nombre: 'ruta de secretos del sistema', re: /\.dsh[\\/]secrets/g },
];

/** Los ficheros que se revisan. */
function ficheros(dir) {
  const salida = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    // El `.git` da igual si es carpeta o FICHERO (en un worktree es un fichero con la ruta del
    // repo: si no se ignora, la ruta de la maquina sale como hallazgo).
    if (entrada.name === '.git') continue;
    if (entrada.isDirectory()) {
      if (IGNORAR_DIRS.has(entrada.name)) continue;
      salida.push(...ficheros(join(dir, entrada.name)));
      continue;
    }
    if (!entrada.isFile()) continue;
    if (IGNORAR_EXT.has(extname(entrada.name).toLowerCase())) continue;
    if (entrada.name === 'escaneo-secretos.mjs') continue;   // este fichero contiene los patrones
    salida.push(join(dir, entrada.name));
  }
  return salida;
}

/** Lo que SÍ puede estar en el repo (endpoints públicos del proveedor y hosts de ejemplo). */
const PERMITIDOS = [
  /^https?:\/\/api\.groq\.com\//,
  /^https?:\/\/openrouter\.ai\//,
  /^https?:\/\/cdn\.jsdelivr\.net\//,
  /^https?:\/\/raw\.githubusercontent\.com\//,
  /^https?:\/\/github\.com\//,
  /^https?:\/\/example\.(com|org|net)\//,
  /^127\.0\.0\.1$/,
  /^0\.0\.0\.0$/,
  /^1\.0\.0\.1$/,
];
function permitido(trozo) {
  return PERMITIDOS.some((re) => re.test(trozo));
}

/** Los hallazgos de un repo. */
export function escanear(raiz = RAIZ) {
  const hallazgos = [];
  for (const fichero of ficheros(raiz)) {
    let texto = '';
    try { texto = readFileSync(fichero, 'utf8'); } catch { continue; }
    for (const patron of PATRONES) {
      patron.re.lastIndex = 0;
      let m;
      while ((m = patron.re.exec(texto)) !== null) {
        const linea = texto.slice(0, m.index).split('\n').length;
        if (permitido(m[0])) continue;
        hallazgos.push({ fichero: relative(raiz, fichero).split('\\').join('/'), linea, que: patron.nombre, trozo: m[0].slice(0, 40) });
      }
    }
  }
  return hallazgos;
}

// Solo si se ejecuta directamente.
if (typeof process !== 'undefined' && process.argv?.[1] && /escaneo-secretos\.mjs$/.test(process.argv[1])) {
  const hallazgos = escanear();
  if (hallazgos.length) {
    console.error('✖ deno-utils es PÚBLICO: hay que quitar esto antes de pushear:');
    for (const h of hallazgos) console.error(`  ${h.fichero}:${h.linea} · ${h.que} · ${h.trozo}`);
    process.exitCode = 1;
  } else {
    console.log('✔ escaneo de secretos: limpio (sin llaves, IPs, hosts ni rutas del sistema)');
  }
}
