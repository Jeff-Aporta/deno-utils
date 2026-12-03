// mod.mjs — el índice de deno-utils: reexporta todos los dominios.
//
// deno-utils es un repo PÚBLICO de utilidades transversales del ecosistema:
// solo código genérico (vale igual en el PC, en el VPS y en cualquier nodo nuevo).
// Aquí no hay secretos, ni IPs, ni rutas del sistema: eso lo pone el consumidor.
//
// Consumo por CDN (SIEMPRE con el SHA pinado):
//   import { completarGratis, transcribirGratis } from 'https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/mod.mjs';
export * from './ia-gratis/mod.mjs';
export { main as cliIaGratis } from './ia-gratis/cli.mjs';
export * from './reintentos/reintentar.mjs';
export * from './ficheros/atomico.mjs';
export * from './telegram/enviar.mjs';
