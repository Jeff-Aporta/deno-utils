// tests/free-ai.test.mjs — QUÉ hace el módulo de IA gratis (no cómo lo hace).
//
//   - las llaves salen del entorno y de los ficheros que declara el consumidor
//   - la rotación reparte entre las llaves disponibles
//   - una llave que da 429 entra en enfriamiento y se salta
//   - OpenRouter solo llama a modelos `:free` (candado)
//   - la transcripción manda el audio a Whisper y devuelve el texto
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { completeFree, inMemoryState, isFree, keys, routes, transcribeFree } from "../free-ai/mod.mjs";

/** Un fetch falso que responde por rutas y deja cuenta de lo que le pidieron. */
function fakeFetch(respuestas) {
  const llamadas = [];
  const pedir = async (url, opciones = {}) => {
    const cuerpo = opciones.body ? String(opciones.body) : "";
    let modelo = "";
    try {
      modelo = JSON.parse(cuerpo).model ?? "";
    } catch { /* STT: es FormData */ }
    llamadas.push({ url, modelo, headers: opciones.headers ?? {} });
    const r = respuestas(url, modelo, opciones, llamadas.length);
    return r;
  };
  pedir.llamadas = llamadas;
  return pedir;
}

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

test("las llaves salen del entorno por contrato (GROQ_API_KEY_1..N, OPENROUTER_API_KEY)", () => {
  const l = keys({ entorno: { GROQ_API_KEY_1: "gsk_a", GROQ_API_KEY_2: "gsk_b", OPENROUTER_API_KEY: "or_x" } });
  assert.deepEqual(l.groq.sort(), ["gsk_a", "gsk_b"]);
  assert.deepEqual(l.openrouter, ["or_x"]);
});

test("GROQ_API_KEYS (lista separada por comas) también vale", () => {
  const l = keys({ entorno: { GROQ_API_KEYS: "gsk_a, gsk_b ,gsk_c" } });
  assert.deepEqual(l.groq, ["gsk_a", "gsk_b", "gsk_c"]);
});

test("las llaves también salen de los ficheros que declara el consumidor", () => {
  const dir = mkdtempSync(join(tmpdir(), "deno-utils-"));
  const env = join(dir, "llaves.env");
  const secrets = join(dir, "secrets.json");
  writeFileSync(env, "GROQ_API_KEY=desde_env\nOPENROUTER_API_KEY_1=or_env\n");
  writeFileSync(secrets, JSON.stringify({ cuenta: { groq: { apiKeys: ["gsk_json"] }, openrouter: { apiKey: "or_json" } } }));
  const l = keys({ entorno: {}, archivos: [env, secrets] });
  assert.ok(l.groq.includes("desde_env"));
  assert.ok(l.groq.includes("gsk_json"));
  assert.ok(l.openrouter.includes("or_env"));
  assert.ok(l.openrouter.includes("or_json"));
});

test("de un JSON de secretos solo se toman las llaves (ni la URL, ni los modelos, ni las notas)", () => {
  const dir = mkdtempSync(join(tmpdir(), "deno-utils-"));
  const secrets = join(dir, "secrets.json");
  writeFileSync(
    secrets,
    JSON.stringify({
      cuenta: {
        openrouter: {
          apiKey: "sk-or-buena",
          baseURL: "https://ejemplo.invalid/openrouter/api/v1",
          modeloPreferido: "nvidia/nemotron:free",
          modelosGratis: ["a/free:free", "b/free:free"],
          nota: "la llave de arriba es la buena",
        },
        groq: { apiKeys: ["gsk-buena", "gsk-otra"], nota: "rotan entre las dos" },
      },
    }),
  );
  const l = keys({ entorno: {}, archivos: [secrets] });
  assert.deepEqual(l.openrouter, ["sk-or-buena"], "la URL, los modelos y la nota no son llaves");
  assert.deepEqual(l.groq.sort(), ["gsk-buena", "gsk-otra"]);
});

test("las rutas combinan llaves y modelos, y OpenRouter solo entra con modelos :free", () => {
  const r = routes({ entorno: { GROQ_API_KEY: "gsk_a", OPENROUTER_API_KEY: "or_a" }, modelosOpenRouter: ["x/pago", "y:free"] });
  const or = r.filter((p) => p.prov === "openrouter");
  assert.ok(or.length > 0);
  for (const p of or) assert.ok(p.modelo.endsWith(":free"), "nunca se llama a un modelo de pago");
  assert.ok(r.some((p) => p.prov === "groq"));
});

test("el candado :free rechaza un id que no es gratis", () => {
  assert.equal(isFree("nvidia/nemotron:free"), true);
  assert.equal(isFree("openai/gpt-4o"), false);
});

test("la rotación reparte la carga entre las llaves disponibles", async () => {
  const usadas = [];
  const fetch = fakeFetch((url, modelo, opciones) => {
    usadas.push(opciones.headers.authorization);
    return httpResponse(200, chat('{"ok":true}'));
  });
  const estado = inMemoryState();
  const fixedRoutes = [
    { prov: "groq", url: "https://ejemplo.invalid/groq/x", key: "gsk_1", modelo: "m1" },
    { prov: "groq", url: "https://ejemplo.invalid/groq/x", key: "gsk_2", modelo: "m2" },
  ];
  for (let i = 0; i < 4; i++) {
    const r = await completeFree([{ role: "user", content: "hola" }], { json: true, fetch, estado, rutas: fixedRoutes });
    assert.equal(r.ok, true);
  }
  assert.ok(new Set(usadas).size >= 2, "la rotación debe repartir entre varias llaves");
  assert.ok(usadas.includes("Bearer gsk_1") && usadas.includes("Bearer gsk_2"), "deben usarse las dos llaves");
});

test("una llave que da 429 entra en enfriamiento y se salta en los siguientes intentos", async () => {
  const usadas = [];
  const fetch = fakeFetch((url, modelo, opciones) => {
    usadas.push(opciones.headers.authorization);
    if (usadas.length === 1) return httpResponse(429, { error: { message: "rate limit" } }, { "retry-after": "60" });
    return httpResponse(200, chat('{"ok":true}'));
  });
  const estado = inMemoryState();
  const fixedRoutes = [
    { prov: "groq", url: "https://ejemplo.invalid/groq/x", key: "gsk_mala", modelo: "m1" },
    { prov: "groq", url: "https://ejemplo.invalid/groq/x", key: "gsk_buena", modelo: "m2" },
  ];
  const r = await completeFree([{ role: "user", content: "hola" }], { json: true, fetch, estado, rutas: fixedRoutes });
  assert.equal(r.ok, true);
  assert.ok(usadas.includes("Bearer gsk_buena"), "debe caer en la llave que sí responde");
  // La llave que dio 429 queda enfriada: no se vuelve a usar.
  const antes = usadas.length;
  await completeFree([{ role: "user", content: "otra" }], { json: true, fetch, estado, rutas: fixedRoutes });
  const nuevas = usadas.slice(antes);
  assert.ok(!nuevas.includes("Bearer gsk_mala"), "la llave enfriada no debe volver a usarse");
});

test("nunca se llama a un modelo de OpenRouter que no sea :free", async () => {
  let llamoPago = false;
  const fetch = fakeFetch(() => {
    llamoPago = true;
    return httpResponse(200, chat('{"ok":true}'));
  });
  await assert.rejects(
    () =>
      completeFree([{ role: "user", content: "hola" }], {
        json: true,
        fetch,
        estado: inMemoryState(),
        rutas: [{ prov: "openrouter", url: "https://ejemplo.invalid/openrouter/x", key: "or_a", modelo: "openai/gpt-4o" }],
        intentos: 3,
        espera: async () => {},
      }),
    /ningún modelo gratis respondió/,
  );
  assert.equal(llamoPago, false, "no debe llamarse a un modelo de pago");
});

test("si no hay llaves, el error lo dice claro", async () => {
  await assert.rejects(
    () => completeFree([{ role: "user", content: "hola" }], { entorno: {}, archivos: [], fetch: fakeFetch(() => httpResponse(200, {})) }),
    /sin llaves gratis/,
  );
});

test("la transcripción manda el audio a Whisper y devuelve el texto", async () => {
  const fetch = fakeFetch(() => httpResponse(200, { text: "  hola que tal  " }));
  const r = await transcribeFree(new Uint8Array([1, 2, 3]), {
    fetch,
    estado: inMemoryState(),
    nombre: "nota.ogg",
    idioma: "es",
    tipo: "audio/ogg",
    rutas: [{ prov: "groq", url: "https://ejemplo.invalid/groq/audio/transcriptions", key: "gsk_a", modelo: "whisper-large-v3-turbo" }],
  });
  assert.equal(r.texto, "hola que tal");
  assert.equal(r._modelo, "groq/whisper-large-v3-turbo");
});

test("la transcripción rota entre las llaves hasta que una responde", async () => {
  const usadas = [];
  const fetch = fakeFetch((url, modelo, opciones) => {
    usadas.push(opciones.headers.authorization);
    if (usadas.length < 2) return httpResponse(500, { error: { message: "boom" } });
    return httpResponse(200, { text: "texto" });
  });
  const r = await transcribeFree(new Uint8Array([1]), {
    fetch,
    estado: inMemoryState(),
    rutas: [
      { prov: "groq", url: "https://ejemplo.invalid/groq/audio/transcriptions", key: "gsk_1", modelo: "whisper-large-v3-turbo" },
      { prov: "groq", url: "https://ejemplo.invalid/groq/audio/transcriptions", key: "gsk_2", modelo: "whisper-large-v3-turbo" },
    ],
  });
  assert.equal(r.texto, "texto");
  assert.ok(new Set(usadas).size >= 2);
});

test("sin llaves de Groq no hay STT, y el error lo dice", async () => {
  await assert.rejects(
    () => transcribeFree(new Uint8Array([1]), { entorno: {}, archivos: [], fetch: fakeFetch(() => httpResponse(200, {})) }),
    /sin llaves de Groq para STT/,
  );
});
