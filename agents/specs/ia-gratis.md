# Especificación: `ia-gratis` (lenguaje y voz gratis)

> QUÉ hace este módulo y qué garantiza. No cómo lo implementa por dentro.

## Propósito

Una sola implementación de **lenguaje gratis** y **voz→texto gratis** que usen todos los sistemas del
ecosistema (bots de Telegram, bot de WhatsApp, CRM, resúmenes, informes). Es la MISMA función en todas partes:
no una implementación por bot.

## Lo que garantiza

1. **Lenguaje (`completarGratis`)** — devuelve un objeto JSON (o texto si se pide así) usando Groq y
   OpenRouter, repartiendo la carga entre **todas** las llaves disponibles.
2. **Voz→texto (`transcribirGratis`)** — transcribe un audio con Whisper de Groq, rotando las llaves.
   Telegram y WhatsApp usan **exactamente esta misma función**. El idioma es **opcional**: si el consumidor
   no lo dice, Whisper lo detecta solo (fuerzar «es» traducía mal las notas de voz en otro idioma).
3. **Nunca se gasta saldo**: OpenRouter solo se llama con modelos cuyo id termina en `:free`. El candado está
   en el código (`esGratis`) y hay una prueba que falla si alguna vez se llamara a un modelo de pago.
4. **Nunca se cae por una llave muerta**: una llave que da 429/402/5xx entra en enfriamiento y se salta; el
   módulo prueba con la siguiente. Si todas están en enfriamiento, espera y reintenta.
5. **Las llaves no se filtran**: ni en la respuesta, ni en los logs, ni en el estado. Solo su identificador corto.
6. **Las llaves son del consumidor**: el módulo no conoce ninguna ruta, ningún nombre de llave ni ningún nodo.

## Contrato de entrada

```js
completarGratis(messages, {
  json: true,            // que la respuesta sea un objeto (por defecto)
  maxTokens: 3000,
  temperatura: 0.2,
  intentos,              // por defecto: 2 por cada ruta disponible
  llaves,                // { groq: [...], openrouter: [...] } (opcional)
  archivos,              // ['/ruta/llaves.env', '/ruta/secrets.json'] (opcional)
  estado,                // { ruta: '/ruta/estado.json' } o un estado en memoria (opcional)
  fetch, espera,         // para las pruebas
})
```

```js
transcribirGratis(bytes, {
  nombre: 'audio.ogg',   // Groq mira la extensión del nombre
  idioma: '',            // VACÍO = Whisper detecta el idioma solo (fuerzarlo traduce mal)
  tipo: 'audio/ogg',
  llaves, archivos, estado, fetch, espera,
})
```

## Contrato de salida

| Función | Devuelve |
|---|---|
| `completarGratis` (json) | `{ ...lo que pidió el modelo, _modelo: 'prov/modelo', _llave: '…4' }` |
| `completarGratis` (texto) | `{ texto, _modelo, _llave }` |
| `transcribirGratis` | `{ texto, _modelo: 'groq/whisper-…', _llave: '…4' }` |

Si ninguna ruta responde, **lanza** un error que dice qué pasó en la última (por ejemplo
`ningún modelo gratis respondió: groq:abc123 429`).

## Dónde están las llaves

| Fuente | Contrato |
|---|---|
| Entorno | `GROQ_API_KEY`, `GROQ_API_KEY_1..N`, `GROQ_API_KEYS` (comas), `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_1..N`, `OPENROUTER_API_KEYS` |
| Ficheros `.env` | `CLAVE=valor` (admite comillas y `export`) |
| Ficheros JSON | Se recorren por el nombre de la propiedad: un camino con `groq` da llaves de Groq, con `openrouter` de OpenRouter. **Solo se acepta lo que parece una credencial** (la hoja se llama como una llave o el valor lleva el prefijo del proveedor): la URL base, los ids de modelo y las notas del JSON no son llaves |
| Directo | `llaves: { groq: [...], openrouter: [...] }` |

## El CLI

```
node ia-gratis/cli.mjs probar                 → una llamada mínima por cada (llave, proveedor)
node ia-gratis/cli.mjs transcribir <archivo> [--idioma es]
```

## Pruebas (sobre el QUÉ)

`pruebas/ia-gratis.test.mjs` (con `fetch` simulado, sin red): las llaves salen del entorno y de los ficheros;
de un JSON de secretos **solo se toman las llaves** (ni la URL base, ni los ids de modelo, ni las notas);
la rotación reparte; una llave con 429 entra en enfriamiento y se salta; el candado `:free` no llama a modelos de
pago; la transcripción manda el audio y devuelve el texto; sin llaves el error es claro.

`pruebas/real.test.mjs`: la prueba real con las llaves del nodo. **Se salta sola** si no hay llaves
(o si las llaves no están declaradas en `IA_GRATIS_ARCHIVOS`).

## Consumidores

| Consumidor | Cómo lo usa |
|---|---|
| `dsh-agentes` | `herramientas/llaves-gratis.mjs` es un envoltorio fino de la copia vendorizada; conserva el CLI `probar` / `transcribir` |
| bots de Telegram y WhatsApp | `transcribirGratis` (la misma función en los dos) por pin SHA o vendorizado |
