# Runbook: actualizar el pin de deno-utils en un consumidor

**Objetivo**: llevar el módulo `ia-gratis` (u otro) de `Jeff-Aporta/deno-utils` a la última versión
verificada en el repo del consumidor, dejando registrado el SHA que se usa.

**Rutas**

| PC | VPS |
|---|---|
| `D:/VPS/transversales/dsh-full/agentes/deno-utils` (este repo) | este repo no se despliega en el VPS (es una librería) |
| `D:/VPS/transversales/<consumidor>` | `/opt/<repo-consumidor>` |

> Este repo es público: aquí no se escriben rutas absolutas de ninguna máquina. `<consumidor>` es el repo que
> vendoriza el módulo; cada consumidor tiene su ruta real en su propia configuración.

## Pasos

1. **Saber el SHA nuevo.** Es el commit del repo público que se quiere usar.

   ```bash
   git -C D:/VPS/transversales/dsh-full/agentes/deno-utils log --oneline -n 5
   ```

   - Verifica: el SHA tiene 40 caracteres en hexadecimal.
   - Si falla: no hay commits nuevos → **PARAR** y reportar (no hay nada que actualizar).

2. **Descargar el módulo y actualizar `vendor.json`** (en el repo del consumidor):

   ```bash
   node agentes/scripts/vendorizar.mjs <carpeta-consumidor> <sha40> <modulo>[,<modulo>...]
   ```

   El script copia cada módulo a `<consumidor>/vendor/deno-utils/<modulo>/` y **MERGEA** el manifiesto
   `<consumidor>/vendor/deno-utils/vendor.json`: `repo`, `sha`, `modulos` (los que ya estaban + los nuevos),
   `actualizado` y `ficheros`. Un consumidor puede usar varios módulos (p. ej. `ia-gratis,reintentos`): el pin
   es el del commit nuevo para **todos** los módulos vendorizados.

   - Verifica: `cat <consumidor>/vendor/deno-utils/vendor.json` → el `sha` es el nuevo y `modulos` trae todos.
   - Si falla (red): reintentar hasta 3 veces; si sigue, **PARAR** y reportar (no dejar el pin a medias).

3. **Comprobar que el consumidor sigue verde** (el gate de su repo):

   ```bash
   node --test pruebas/
   ```

   - Verifica: 0 fallos.
   - Si falla: el fallo es del código del consumidor (no del módulo) → arreglarlo y volver al paso 2.
     Si el fallo es del módulo → **PARAR**, arreglar en `deno-utils` y repetir desde el paso 1.

4. **Commit y push** (desde el repo del consumidor, con commit selectivo):

   ```bash
   git add vendor/deno-utils
   git commit -m "deno-utils: sube el pin a <sha40>"
   git pull --rebase --autostash
   git push
   ```

   - Verifica: `git log --oneline -n 1` muestra el commit; `git status -s` sale vacío.
   - Si falla el push: reintentar una vez; si sigue, **PARAR** y reportar (no dejar el commit a medias).

5. **Avisar al VPS** (si el consumidor se despliega allí): el push dispara `avisar-vps`.

   ```bash
   ssh -i <llave-del-nodo> -o BatchMode=yes -o ConnectTimeout=40 <usuario>@<host-vps> 'git -C /opt/<repo-consumidor> log --oneline -n 1'
   ```

   - Verifica: el SHA del VPS es el mismo que el del PC.
   - Si falla: 3 reintentos; si sigue, **PARAR** y reportar.

## Informe

```
RUNBOOK: actualizar-pin
REPO: <consumidor>
SHA: <sha40>
PASOS: <n ok>/5
RESULTADO: <OK|FALLO>
```
