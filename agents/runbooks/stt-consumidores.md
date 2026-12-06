# Runbook: el STT compartido en los bots (WhatsApp y Telegram)

**Objetivo**: que el bot de WhatsApp y el de Telegram **transcriban las notas de voz con la MISMA función**
(`transcribirGratis` de este repo) y que ambos usen **el mismo SHA pinado**. Nada de una implementación por bot.

**Rutas**

| PC | VPS |
|---|---|
| `D:/VPS/transversales/dsh-full/agentes/deno-utils` (este repo) | este repo no se despliega en el VPS (es una librería) |
| `D:/VPS/transversales/<bot>` (el clon del consumidor) | `/opt/<bot>` (el despliegue) |

> Este repo es público: aquí no se escriben rutas absolutas de ninguna máquina. `<bot>` es el repo que
> vendoriza el módulo; cada bot tiene su ruta real en su propia configuración.

## Los dos consumidores

| Consumidor | Qué consume | Dónde lo usa |
|---|---|---|
| Bot de WhatsApp | `vendor/deno-utils/ia-gratis/mod.mjs` | `src/stt.ts`: descarga el medio de la Graph API y transcribe |
| Bot de Telegram | `vendor/deno-utils/ia-gratis/mod.mjs` | `src/stt.ts`: descarga la voz de Telegram y transcribe |

Los dos usan **la misma función** (`transcribirGratis`) y **el mismo SHA**: si un bot va con un SHA y el otro
con otro, ya no es «la misma función» (puede ser una versión distinta).

## Pasos

1. **Saber el SHA nuevo y ver que el módulo está verde** (en este repo):

   ```bash
   deno task test:all
   git log --oneline -n 1
   ```

   - Verifica: las pruebas en verde y el SHA con 40 caracteres.
   - Si falla: **PARAR** y arreglar aquí (el módulo es la fuente; los consumidores no lo arreglan).

2. **Ver en qué SHA está cada consumidor** (antes de tocar nada):

   ```bash
   node agents/scripts/pin.mjs --consumidores <carpeta-bot-whatsapp> <carpeta-bot-telegram>
   ```

   - Verifica: las dos líneas dicen el mismo SHA (o «sin vendorizar»).
   - Si falla: si un consumidor está sin vendorizar, se hace el paso 3 con él.

3. **Vendorizar el módulo nuevo en los dos bots** (copia + manifiesto con el pin):

   ```bash
   node agents/scripts/vendorizar.mjs <carpeta-bot-whatsapp> <sha40>
   node agents/scripts/vendorizar.mjs <carpeta-bot-telegram> <sha40>
   ```

   - Verifica: `cat <carpeta-bot>/vendor/deno-utils/vendor.json` → el `sha` es el nuevo en los dos, y el
     `repo` es `Jeff-Aporta/deno-utils`.
   - Si falla: si el SHA no existe en el repo, el script **no copia nada**: es un SHA inventado. **PARAR**.

4. **Comprobar que los dos bots siguen verdes** (el gate de cada repo):

   ```bash
   deno task check && deno task test
   ```

   - Verifica: 0 fallos en los dos.
   - Si falla: si el fallo es del código del bot → se arregla y se vuelve al paso 3. Si el fallo es del
     módulo → **PARAR**, arreglar en `deno-utils` y repetir desde el paso 1.

5. **La prueba real** (un audio con voz, transcrito de verdad por Groq):

   ```bash
   node ia-gratis/cli.mjs transcribir <archivo.ogg>
   ```

   - Verifica: el texto que dice el audio.
   - Si falla: el motivo dice si no hay llaves (`IA_GRATIS_ARCHIVOS` mal puesto), si la llave está en
     enfriamiento o si no hay red.

6. **Commit y push de cada consumidor** (commit selectivo, sin co-autores):

   ```bash
   git add vendor/deno-utils
   git commit -m "deno-utils: sube el pin a <sha40>"
   git pull --rebase --autostash
   git push
   ```

   - Verifica: `git log --oneline -n 1` muestra el commit; `git status -s` sale vacío.
   - Si falla el push: reintentar una vez; si sigue, **PARAR** y reportar.

7. **Avisar al VPS** (si el bot se despliega allí): el push dispara `avisar-vps`.

   ```bash
   git -C /opt/<bot> log --oneline -n 1
   systemctl restart <servicio-del-bot>
   ```

   - Verifica: el SHA del VPS es el mismo que el del PC y el servicio está vivo.
   - Si falla: 3 reintentos; si sigue, **PARAR** y reportar.

8. **Que los dos bots usen el mismo SHA** (la comprobación final):

   ```bash
   node agents/scripts/pin.mjs --consumidores <carpeta-bot-whatsapp> <carpeta-bot-telegram>
   ```

   - Verifica: las dos líneas con el mismo SHA y `✔`.
   - Si falla: **PARAR**: con SHA distintos, los dos bots NO usan la misma función.

## Informe

```
RUNBOOK: stt-consumidores
SHA: <sha40>
WHATSAPP: <sha del bot>
TELEGRAM: <sha del bot>
MISMO SHA: <si|no>
PRUEBA REAL: <el texto que salió | NO (motivo)>
PASOS: <n ok>/8
RESULTADO: <OK|FALLO>
```
