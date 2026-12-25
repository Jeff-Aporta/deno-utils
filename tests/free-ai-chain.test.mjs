// tests/free-ai-chain.test.mjs — QUÉ hace la cadena de modelos gratis de OpenRouter.
//
//   - los DIEZ modelos vienen en el orden del autor y son la fuente única
//   - el orden manda: se recorren del primero al último y se saltan los que están en pausa
//   - la pausa es POR MODELO: 5 min y cada fallo seguido lo dobla (hasta 6 h); un acierto lo deja a cero
//   - un fallo de la LLAVE (402) no castiga al modelo: la otra llave responde
//   - una respuesta vacía pasa al siguiente modelo
//   - cuando vence una pausa, solo UNA llamada la prueba (aunque haya dos procesos)
//   - si todos están en pausa, el error dice la hora del próximo intento y no se llama a nadie
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createServer } from "node:http";
import { spawn } from "node:child_process";
import {
  completeFree,
  DEFAULT_OPENROUTER_MODELS,
  fileState,
  inMemoryState,
  keyId,
  modelChain,
  modelId,
} from "../free-ai/mod.mjs";

/** Una respuesta HTTP falsa. */
function httpResponse(status, cuerpo, cabeceras = {}) {
  const mapa = new Map(Object.entries(cabeceras).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    headers: { get: (k) => mapa.get(String(k).toLowerCase()) ?? null },
    json: async () => cuerpo,
  };
}

/** El cuerpo de un chat que responde con un texto. */
const chat = (texto) => ({ choices: [{ message: { content: texto } }] });

/** Un fetch falso que responde por modelo y deja cuenta de lo que le pidieron. */
function fakeFetch(responder) {
  const llamadas = [];
  const pedir = async (url, opciones = {}) => {
    const cuerpo = opciones.body ? String(opciones.body) : "";
    let modelo = "";
    try {
      modelo = JSON.parse(cuerpo).model ?? "";
    } catch { /* sin cuerpo JSON */ }
    const llamada = { url, modelo, key: String(opciones.headers?.authorization ?? "") };
    llamadas.push(llamada);
    return responder(modelo, llamada, llamadas.length);
  };
  pedir.llamadas = llamadas;
  return pedir;
}

/** Una ruta de OpenRouter con una llave. */
// La URL es de EJEMPLO: el fetch de la prueba es falso (no se llama a nadie).
const route = (modelo, key) => ({ prov: "openrouter", url: "https://ejemplo.invalid/chat/completions", key, modelo });

/** Las opciones de una llamada: sin esperas (el reloj es el del estado, no el real). */
const opt = (extra = {}) => ({ json: true, maxWaitMs: 0, ...extra });

/** El estado en memoria de un modelo: se acaba su pausa (como si hubiera pasado el tiempo). */
function expire(state, mid) {
  const data = state.read();
  if (data[mid]) data[mid].until = 0;
}

test("los DIEZ modelos de OpenRouter vienen en el orden del autor (fuente única)", () => {
  assert.deepEqual(DEFAULT_OPENROUTER_MODELS, [
    "particle-ai/particle-1:free",
    "prime-intellect/intellect-4:free",
    "z-ai/glm-5.3:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "nvidia/nemotron-3.5-super-vl:free",
    "google/gemma-4-26b-a4b-it:free",
    "recursive/flint-v1.1:free",
    "nvidia/nemotron-3.5-lightning:free",
  ]);
  for (const modelo of DEFAULT_OPENROUTER_MODELS) assert.ok(modelo.endsWith(":free"), "ningún modelo de pago");
});

test("el orden manda: los modelos se prueban del primero al último", async () => {
  const fetch = fakeFetch((modelo) => (modelo === "c:free" ? httpResponse(200, chat('{"ok":true}')) : httpResponse(500, { error: { message: "boom" } })));
  const state = inMemoryState();
  const r = await completeFree([{ role: "user", content: "hola" }], opt({
    fetch,
    state,
    routes: [route("a:free", "or_1"), route("b:free", "or_1"), route("c:free", "or_1")],
  }));
  assert.equal(r.ok, true);
  assert.deepEqual(fetch.llamadas.map((c) => c.modelo), ["a:free", "b:free", "c:free"]);
});

test("la pausa es POR MODELO: 5 min y cada fallo seguido lo dobla, hasta 6 h", async () => {
  const state = inMemoryState();
  const mid = modelId("openrouter", "a:free");
  const fetch = fakeFetch(() => httpResponse(500, { error: { message: "boom" } }));
  const minutos = (ms) => Math.round(ms / 60000);
  const esperado = [5, 10, 20, 40, 80, 160, 320, 360];
  for (const paso of esperado) {
    await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes: [route("a:free", "or_1")] })));
    assert.equal(minutos(state.step(mid)), paso, `el fallo ${state.modelFailures(mid)} debería pausar ${paso} min`);
    assert.ok(state.modelUntil(mid) > Date.now(), "el modelo queda en pausa");
    expire(state, mid); // pasa el tiempo: la pausa se acaba
  }
  assert.equal(state.modelFailures(mid), 8);
});

test("la pausa y su tope son configurables", async () => {
  const state = inMemoryState({ modelFirstStepMs: 1000, modelMaxStepMs: 4000 });
  const mid = modelId("openrouter", "a:free");
  const fetch = fakeFetch(() => httpResponse(500, { error: { message: "boom" } }));
  const pasos = [];
  for (let i = 0; i < 4; i++) {
    await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes: [route("a:free", "or_1")] })));
    pasos.push(state.step(mid));
    expire(state, mid);
  }
  assert.deepEqual(pasos, [1000, 2000, 4000, 4000]);
});

test("un acierto deja el modelo a cero (y se apunta su último acierto)", async () => {
  const state = inMemoryState();
  const mid = modelId("openrouter", "a:free");
  let fallar = true;
  const fetch = fakeFetch(() => (fallar ? httpResponse(500, { error: { message: "boom" } }) : httpResponse(200, chat('{"ok":true}'))));
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes: [route("a:free", "or_1")] })));
  assert.equal(state.modelFailures(mid), 1);
  expire(state, mid);
  fallar = false;
  const r = await completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes: [route("a:free", "or_1")] }));
  assert.equal(r.ok, true);
  assert.equal(state.modelFailures(mid), 0, "un acierto reinicia los fallos seguidos");
  assert.equal(state.modelUntil(mid), 0, "un acierto deja el modelo sin pausa");
  assert.ok(state.modelLastSuccess(mid) > 0, "se apunta el último acierto");
});

test("un modelo en pausa NO recibe peticiones", async () => {
  const state = inMemoryState();
  const fetch = fakeFetch(() => httpResponse(500, { error: { message: "boom" } }));
  const routes = [route("a:free", "or_1"), route("b:free", "or_1")];
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes })));
  const before = fetch.llamadas.length;
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes })));
  const nuevas = fetch.llamadas.slice(before);
  assert.equal(nuevas.filter((c) => c.modelo === "a:free").length, 0, "el modelo en pausa no se llama");
});

test("un 402 de una llave NO pone en pausa el modelo: la otra llave responde", async () => {
  const state = inMemoryState();
  const mid = modelId("openrouter", "a:free");
  const fetch = fakeFetch((modelo, llamada) =>
    llamada.key.endsWith("or_mala") ? httpResponse(402, { error: { message: "sin saldo" } }) : httpResponse(200, chat('{"ok":true}'))
  );
  const r = await completeFree([{ role: "user", content: "hola" }], opt({
    fetch,
    state,
    routes: [route("a:free", "or_mala"), route("a:free", "or_buena")],
  }));
  assert.equal(r.ok, true);
  assert.equal(r._llave, "…uena", "responde la segunda llave");
  assert.equal(state.modelFailures(mid), 0, "el fallo de la llave no castiga al modelo");
  assert.equal(state.modelUntil(mid), 0);
  // La llave mala puede no llegar a probarse (la rotación puede empezar por la buena): si se probó, queda enfriada.
  const probada = fetch.llamadas.some((c) => c.key.endsWith("or_mala"));
  if (probada) {
    assert.ok(state.until(keyId({ prov: "openrouter", key: "or_mala" })) > Date.now(), "la llave que falló queda enfriada");
  }
});

test("una respuesta VACÍA pasa al siguiente modelo", async () => {
  const state = inMemoryState();
  const fetch = fakeFetch((modelo) =>
    modelo === "a:free" ? httpResponse(200, chat("")) : httpResponse(200, chat('{"ok":true}'))
  );
  const r = await completeFree([{ role: "user", content: "hola" }], opt({
    fetch,
    state,
    routes: [route("a:free", "or_1"), route("b:free", "or_1")],
  }));
  assert.equal(r.ok, true);
  assert.equal(r._modelo, "openrouter/b:free");
  assert.equal(state.modelFailures(modelId("openrouter", "a:free")), 1, "la respuesta vacía es un fallo del modelo");
});

test("un 404 es un fallo del MODELO y un 429 diario es un fallo de la LLAVE", async () => {
  const state404 = inMemoryState();
  const fetch404 = fakeFetch(() => httpResponse(404, { error: { message: "no existe" } }));
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch: fetch404, state: state404, routes: [route("a:free", "or_1")] })));
  assert.equal(state404.modelFailures(modelId("openrouter", "a:free")), 1, "el 404 castiga al modelo");

  const state429 = inMemoryState();
  const fetch429 = fakeFetch(() => httpResponse(429, { error: { message: "this key reached its daily limit" } }));
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch: fetch429, state: state429, routes: [route("a:free", "or_1")] })));
  assert.equal(state429.modelFailures(modelId("openrouter", "a:free")), 0, "el límite diario es de la llave");
  assert.ok(state429.until(keyId({ prov: "openrouter", key: "or_1" })) > Date.now(), "la llave queda enfriada hasta su reinicio");
});

test("si el retry-after es mayor, manda ese", async () => {
  const state = inMemoryState();
  const fetch = fakeFetch(() => httpResponse(429, { error: { message: "rate limit" } }, { "retry-after": "3600" }));
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes: [route("a:free", "or_1")] })));
  assert.equal(state.step(modelId("openrouter", "a:free")), 3600000);
});

test("si todos están en pausa, el error dice la hora del próximo intento y no se llama a nadie", async () => {
  const state = inMemoryState();
  const fetch = fakeFetch(() => httpResponse(500, { error: { message: "boom" } }));
  const routes = [route("a:free", "or_1")];
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes })));
  const before = fetch.llamadas.length;
  await assert.rejects(
    () => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes })),
    /próximo intento es a las \d{2}:\d{2}/,
  );
  assert.equal(fetch.llamadas.length, before, "no se martillea: nadie recibe peticiones");
});

test("el panel ve la cadena: los diez modelos, con su estado y su último acierto", async () => {
  const state = inMemoryState();
  const fetch = fakeFetch(() => httpResponse(500, { error: { message: "boom" } }));
  await assert.rejects(() => completeFree([{ role: "user", content: "hola" }], opt({ fetch, state, routes: [route(DEFAULT_OPENROUTER_MODELS[0], "or_1")] })));
  const chain = modelChain({ state });
  assert.equal(chain.length, 10);
  assert.equal(chain[0].model, DEFAULT_OPENROUTER_MODELS[0]);
  assert.equal(chain[0].state, "paused");
  assert.equal(chain[0].failures, 1);
  assert.ok(chain[0].until > Date.now());
  assert.equal(chain[1].state, "ready");
});

test("dos procesos a la vez al vencer la pausa: sale UNA sola petición de prueba", async () => {
  const dir = mkdtempSync(join(tmpdir(), "deno-utils-chain-"));
  const statePath = join(dir, "estado.json");
  const modelo = "a:free";
  const mid = modelId("openrouter", modelo);
  // El modelo acaba de fallar y su pausa vence AHORA: toca probarlo (una sola llamada).
  writeFileSync(statePath, JSON.stringify({ [mid]: { until: 0, step: 300000, failures: 1 } }));

  let peticiones = 0;
  const server = createServer((req, res) => {
    peticiones += 1;
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "boom" } }));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const port = server.address().port;

  const script = join(dir, "child.mjs");
  const modUrl = new URL("../free-ai/mod.mjs", import.meta.url);
  writeFileSync(
    script,
    [
      `import { completeFree, fileState } from ${JSON.stringify(modUrl.href)};`,
      `const state = fileState(${JSON.stringify(statePath)});`,
      `const routes = [{ prov: "openrouter", url: "http://127.0.0.1:${port}/x", key: "or_1", modelo: ${JSON.stringify(modelo)} }];`,
      `try {`,
      `  await completeFree([{ role: "user", content: "hola" }], { json: true, maxWaitMs: 0, state, routes });`,
      `} catch { /* se espera que falle: el modelo está en pausa */ }`,
      "",
    ].join("\n"),
  );

  const hijo = () =>
    new Promise((ok) => {
      // El hijo se lanza con el runtime de este proceso (Node o Deno): en Deno hacen falta permisos para
      // leer el estado, escribir la sonda y hacer la llamada.
      const enDeno = typeof Deno !== "undefined";
      const ejecutable = enDeno ? Deno.execPath() : process.execPath;
      const argumentos = enDeno ? ["run", "-A", script] : [script];
      const proc = spawn(ejecutable, argumentos, { stdio: "ignore" });
      proc.on("close", () => ok());
    });
  await Promise.all([hijo(), hijo()]);
  server.close();
  assert.equal(peticiones, 1, "solo un proceso hace la llamada de prueba");
});
