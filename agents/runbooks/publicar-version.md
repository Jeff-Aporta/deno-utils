# Runbook: publicar una versión de deno-utils

**Objetivo**: dejar una versión nueva de este repo (público) verificada, con su SHA publicado, para que los
consumidores la puedan pinar.

**Rutas**

| PC | VPS |
|---|---|
| `D:/VPS/transversales/dsh-full/agentes/deno-utils` (este repo) | este repo no se despliega en el VPS (es una librería) |

> Este repo es público: aquí no se escriben rutas absolutas de ninguna máquina.

## Pasos

1. **Preparar el cambio** (en el repo, con commit selectivo):

   ```bash
   git status -s
   git add <solo los ficheros del cambio>
   git commit -m "<qué cambia y por qué>"
   ```

   - Verifica: `git status -s` sale vacío y el commit no lleva `Co-Authored-By`.
   - Si falla: **PARAR** y reportar (no commits a medias).

2. **La puerta (obligatoria, este repo es público):**

   ```bash
   deno task publicar
   ```

   Corre `deno task check`, `deno task test:all` y el escaneo de secretos.
   - Verifica: todo en verde y el escaneo dice «limpio».
   - Si falla: arreglar la causa y volver al paso 2. **Nunca** se salta ni se desactiva una prueba.

3. **Push:**

   ```bash
   git pull --rebase --autostash
   git push origin main
   ```

   - Verifica: `git log --oneline -n 1` y `git status -s` vacío.
   - Si falla: reintentar una vez; si sigue, **PARAR** y reportar.

4. **Publicar el SHA nuevo** en los sitios donde se lee:

   - `AGENTS.md` de este repo (la tabla de pins).
   - `README.md` de este repo.
   - La skill `procedimientos-replicables` (§2, «deno-utils/ia-gratis») en `~/.claude/skills`,
     `~/.claude2/skills` y en el repo `dsh-agentes` (`skills/procedimientos-replicables/SKILL.md`).

   ```bash
   git rev-parse HEAD
   ```

   - Verifica: el SHA de los cuatro sitios es el mismo.
   - Si falla: **PARAR** y reportar qué sitio quedó sin actualizar.

5. **Copiar la herramienta que envuelve al módulo a cada nodo** (el envoltorio de las llaves vive junto al
   gestor de cada nodo; el módulo, en el `vendor/` de cada uno):

   | Nodo | Dónde va el envoltorio | Dónde va la copia del módulo |
   |---|---|---|
   | PC | la carpeta de trabajo del gestor (junto a sus scripts) | `vendor/deno-utils/` de esa misma carpeta |
   | VPS | la carpeta de trabajo del gestor del VPS | `vendor/deno-utils/` de esa misma carpeta |

   ```bash
   node agents/scripts/vendorizar.mjs <carpeta-de-trabajo> <sha40> ia-gratis
   ```

   - Verifica: el envoltorio carga sin error (`node -e "import('<ruta>/llaves-gratis.mjs')"` sale sin
     «falta la copia vendorizada») y su `vendor/deno-utils/vendor.json` tiene el SHA nuevo.
   - Si falla: **PARAR**: sin la copia vendorizada, el envoltorio no arranca y el nodo se queda sin IA gratis.

6. **Avisar a los consumidores** (los que vendorizan): cada consumidor tiene su runbook
   `actualizar-pin` (este repo, `agents/runbooks/actualizar-pin.md`).

   ```bash
   node agents/scripts/vendorizar.mjs <carpeta-consumidor> <sha40>
   ```

   - Verifica: `vendor/deno-utils/vendor.json` en el consumidor tiene el SHA nuevo.
   - Si falla: **PARAR** y reportar.

## Informe

```
RUNBOOK: publicar-version
SHA: <sha40>
PASOS: <n ok>/6
RESULTADO: <OK|FALLO>
```
