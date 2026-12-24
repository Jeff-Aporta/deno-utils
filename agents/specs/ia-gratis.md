# Especificación: `free-ai` (lenguaje y voz gratis)

> QUÉ hace este módulo y qué garantiza. No cómo lo implementa por dentro.

## Propósito

Una sola implementación de **lenguaje gratis** y **voz→texto gratis** que usen todos los sistemas del
ecosistema (bots de Telegram, bot de WhatsApp, CRM, resúmenes, informes). Es la MISMA función en todas partes:
no una implementación por bot.

## Lo que garantiza

1. **Lenguaje (`completeFree`)** — devuelve un objeto JSON (o texto si se pide así) usando Groq y
   OpenRouter, repartiendo la carga entre **todas** las llaves disponibles.
2. **Voz→texto (`transcribeFree`)** — transcribe un audio con Whisper de Groq, rotando las llaves.
   Telegram y WhatsApp usan **exactamente esta misma función**. El idioma es **opcional**: si el consumidor
   no lo dice, Whisper lo detecta solo (fuerzar «es» traducía mal las notas de voz en otro idioma).
3. **Nunca se gasta saldo**: OpenRouter solo se llama con modelos cuyo id termina en `:free`. El candado está
   en el código (`isFree`) y hay una prueba que falla si alguna vez se llamara a un modelo de pago.
4. **Nunca se cae por una llave muerta**: una llave que da 401/402/403 (o el 429 del límite diario) entra en
   enfriamiento y se salta; el módulo prueba con la siguiente. Si todas están en enfriamiento, espera y reintenta.
5. **Las llaves no se filtran**: ni en la respuesta, ni en los logs, ni en el estado. Solo su identificador corto.
6. **Las llaves son del consumidor**: el módulo no conoce ninguna ruta, ningún nombre de llave ni ningún nodo.
7. **La cadena de OpenRouter**: los **diez** modelos `:free` se prueban **en el orden que fijó el autor**, del
   primero al último, saltándose los que están en pausa (ver abajo). Con dos llaves se prueba el modelo con la
   llave que toca y, si el fallo es de la llave, con la otra, antes de pasar al siguiente modelo.
8. **El enfriamiento es por MODELO** y lo comparten las dos llaves: 5 min y cada fallo seguido lo dobla
   (5, 10, 20, 40 min…) hasta un tope de 6 h; **una respuesta válida lo deja a cero**. Un fallo de la **llave**
   (401/402/403 o el 429 del límite diario) NO castiga al modelo: enfría la llave hasta el reinicio del día.
9. **La sonda es única**: al vencer la pausa de un modelo, **una sola llamada** lo prueba (aunque haya dos
   procesos); el resto lo salta hasta saber el resultado. Si todos están en pausa, el error dice **la hora del
   próximo intento** y no se martillea.

## Contrato de entrada

```js
completeFree(messages, {
  json: true,            // que la respuesta sea un objeto (por defecto)
  maxTokens: 3000,
  temperature: 0.2,
  attempts,              // por defecto: 2 por cada ruta disponible
  keys,                  // { groq: [...], openrouter: [...] } (opcional)
  files,                 // ['/ruta/llaves.env', '/ruta/secrets.json'] (opcional)
  state,                 // { path: '/ruta/estado.json' } o un estado en memoria (opcional)
  fetch, wait,           // para las pruebas
})
```

Durante el periodo de gracia (migración de idioma, 11-dic-2026) se aceptan **también** los nombres viejos:
`intentos`, `llaves`, `archivos`, `estado`, `espera` y `temperatura`.

```js
transcribeFree(bytes, {
  nombre: 'audio.ogg',   // Groq mira la extensión del nombre
  idioma: '',            // VACÍO = Whisper detecta el idioma solo (fuerzarlo traduce mal)
  tipo: 'audio/ogg',
  keys, files, state, fetch, wait,
})
```

## Contrato de salida

| Función | Devuelve |
|---|---|
| `completeFree` (json) | `{ ...lo que pidió el modelo, _modelo: 'prov/modelo', _llave: '…4' }` |
| `completeFree` (texto) | `{ texto, _modelo, _llave }` |
| `transcribeFree` | `{ texto, _modelo: 'groq/whisper-…', _llave: '…4' }` |

Si ninguna ruta responde, **lanza** un error que dice qué pasó en la última (por ejemplo
`ningún modelo gratis respondió: groq:abc123 429`).

Si **todos** los modelos de OpenRouter están en pausa, el error dice la hora del próximo intento:
`todos los modelos de OpenRouter están en pausa; el próximo intento es a las 14:35 (particle-ai/particle-1:free)`.

## Dónde están las llaves

| Fuente | Contrato |
|---|---|
| Entorno | `GROQ_API_KEY`, `GROQ_API_KEY_1..N`, `GROQ_API_KEYS` (comas), `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_1..N`, `OPENROUTER_API_KEYS` |
| Ficheros `.env` | `CLAVE=valor` (admite comillas y `export`) |
| Ficheros JSON | Se recorren por el nombre de la propiedad: un camino con `groq` da llaves de Groq, con `openrouter` de OpenRouter. **Solo se acepta lo que parece una credencial** (la hoja se llama como una llave o el valor lleva el prefijo del proveedor): la URL base, los ids de modelo y las notas del JSON no son llaves |
| Directo | `keys: { groq: [...], openrouter: [...] }` |

## El CLI

```
node free-ai/cli.mjs probe                    → una llamada mínima por cada (llave, proveedor)
node free-ai/cli.mjs chain                    → la cadena de los diez modelos con su estado
node free-ai/cli.mjs transcribe <archivo> [--lang es]
```

## La cadena de OpenRouter (la fuente única)

La lista vive en **una sola fuente**: `DEFAULT_OPENROUTER_MODELS`, en `free-ai/keys.mjs`. Los consumidores la
leen de ahí (vendorizados o por CDN) y **no la repiten**.

| # | Modelo |
|---|---|
| 1 | `particle-ai/particle-1:free` |
| 2 | `prime-intellect/intellect-4:free` |
| 3 | `z-ai/glm-5.3:free` |
| 4 | `nvidia/nemotron-3-ultra-550b-a55b:free` |
| 5 | `google/gemma-4-31b-it:free` |
| 6 | `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` |
| 7 | `nvidia/nemotron-3.5-super-vl:free` |
| 8 | `google/gemma-4-26b-a4b-it:free` |
| 9 | `recursive/flint-v1.1:free` |
| 10 | `nvidia/nemotron-3.5-lightning:free` |

El estado de la cadena (lo que ve el panel) lo da `modelChain({ state })`:
`[{ modelo, estado: 'disponible' | 'pausa', hasta, fallos, ultimoAcierto }, …]`, los diez y en orden.

## Pruebas (sobre el QUÉ)

`tests/free-ai.test.mjs` (con `fetch` simulado, sin red): las llaves salen del entorno y de los ficheros;
de un JSON de secretos **solo se toman las llaves** (ni la URL base, ni los ids de modelo, ni las notas);
la rotación reparte; una llave con 429 entra en enfriamiento y se salta; el candado `:free` no llama a modelos de
pago; la transcripción manda el audio y devuelve el texto; sin llaves el error es claro.

`tests/free-ai-chain.test.mjs` (con `fetch` simulado, sin red): los diez modelos vienen en el orden del autor; el
orden manda; la pausa es por modelo (5, 10, 20, 40 min… hasta 6 h) y un acierto la deja a cero; un modelo en pausa
recibe 0 peticiones; un 402 de una llave no pone en pausa el modelo (la otra llave responde); una respuesta vacía
pasa al siguiente modelo; un 404 castiga al modelo y el 429 diario castiga a la llave; si todos están en pausa el
error dice la hora y nadie recibe peticiones; **dos procesos a la vez al vencer la pausa hacen UNA sola llamada**.

`tests/real.test.mjs`: la prueba real con las llaves del nodo. **Se salta sola** si no hay llaves
(o si las llaves no están declaradas en `IA_GRATIS_ARCHIVOS`).

## Consumidores

| Consumidor | Cómo lo usa |
|---|---|
| `dsh-agentes` | `herramientas/llaves-gratis.mjs` es un envoltorio fino de la copia vendorizada; conserva el CLI `probe` / `transcribe` |
| bots de Telegram y WhatsApp | `transcribeFree` (la misma función en los dos) por pin SHA o vendorizado |
