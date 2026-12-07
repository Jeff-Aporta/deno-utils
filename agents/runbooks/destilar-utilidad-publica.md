# Runbook: destilar una utilidad duplicada al repo público y encolar su adopción

**Objetivo**: que una utilidad que está **repetida en dos repos o más** pase a vivir **una sola vez** en este
repo público (como módulo ESM pineado por SHA), y que cada consumidor la adopte **por su cuenta** (un encargo
por repo), sin que dos encargos toquen el mismo repo a la vez.

**Rutas**

| Qué | Dónde |
|---|---|
| Este repo (la fuente) | el clon local de este repo (`dsh-full/agentes/deno-utils`) |
| La herramienta que vendoriza | `agents/scripts/vendorizar.mjs` (de este repo) |
| El script que escanea secretos | `agents/scripts/escaneo-secretos.mjs` (de este repo) |
| Los consumidores | el repo que la usa (cada uno con su `vendor/deno-utils/vendor.json`) |

> Este repo es público: aquí no se escriben rutas absolutas de ninguna máquina ni ningún nombre de llave.

## Pasos

1. **Confirmar que la utilidad es genérica** (si es de UI → `iswc-base`; de datos/API → `DER`; de un nodo →
   se queda en su repo). Está en la tabla de decisión de
   [`agents/specs/inventario-duplicados.md`](../specs/inventario-duplicados.md).

   - Verifica: la tabla dice en qué repos está la copia y cuál es la decisión.
   - Si falla: la utilidad no es transversal → **PARAR** y no traerla aquí.

2. **Destilar el módulo** (código puro, sin dependencias npm, con su contrato en `agents/specs/<dominio>.md`):

   ```bash
   deno task check
   ```

   - Verifica: `deno check` no se queja del módulo nuevo.
   - Si falla: **PARAR** y arreglar el módulo aquí (el módulo es la fuente; los consumidores no lo arreglan).

3. **Las pruebas hablan del QUÉ** (no del cómo): al menos una por garantía (rotación, enfriamiento, candado
   `:free`, STT) con `fetch` simulado, y una real que **se salta sola** si el nodo no tiene llaves.

   ```bash
   deno task test
   ```

   - Verifica: 0 fallos; la real aparece como «skipped» si no hay llaves (no como fallo).
   - Si falla: **PARAR** y arreglar la causa. Nunca se desactiva ni se salta una prueba.

4. **La puerta (obligatoria; este repo es público)**:

   ```bash
   deno task publicar
   ```

   - Verifica: check + test:all + escaneo de secretos, todo en verde y el escaneo «limpio».
   - Si falla: **PARAR**. El escaneo falla si hay llaves, IPs, hosts, rutas del sistema o rutas de secretos:
     eso no entra en un repo público (la config local del nodo lo pone el consumidor).

5. **Commit y push** (commit selectivo, sin co-autores):

   ```bash
   git add <solo los ficheros del cambio>
   git commit -m "<qué cambia y por qué>"
   git pull --rebase --autostash
   git push origin main
   ```

   - Verifica: `git log --oneline -n 1` y `git status -s` vacío; el commit **no** lleva `Co-Authored-By`.
   - Si falla el push: reintentar una vez; si sigue, **PARAR** y reportar.

6. **Publicar el pin** (el SHA donde el módulo cambió por última vez) en los sitios donde se lee:
   `AGENTS.md` (tabla de pins), `README.md` y la skill `procedimientos-replicables` (§2) en `~/.claude/skills`,
   `~/.claude2/skills` y en el repo `dsh-agentes` (`skills/procedimientos-replicables/SKILL.md`).

   ```bash
   git rev-parse HEAD
   ```

   - Verifica: el SHA es el mismo en los cuatro sitios y es de 40 caracteres.
   - Si falla: **PARAR** y reportar qué sitio quedó sin actualizar.

7. **Un encargo por consumidor** (uno por repo, para que no se fusionen cambios entre encargos):

   ```bash
   node <gestor>/gestor.mjs encolar dedup-<repo> <carpeta> 35 rw "" agents-<repo>
   ```

   - El brief dice **qué** duplicado se borra, **qué** módulo lo sustituye y **qué NO tocar** (lo de UI, lo de
     otro dominio), y termina con el cierre común.
   - Si el repo **ya tiene** `agents/` aplicado: sin dependencia (no hay nada que esperar).
   - Si no la tiene: depende de `agents-<repo>` (para que no se solapen los cambios).
   - Verifica: el encargo aparece en la cola del nodo que le toca (la carpeta del repo decide el nodo).
   - Si falla: **PARAR**: un encargo sin brief no sirve.

8. **Avisar a los consumidores**: cada consumidor tiene su runbook `actualizar-pin` (este repo). Para **subir el
   pin** de un consumidor que ya usa el módulo:

   ```bash
   node agents/scripts/vendorizar.mjs <carpeta-consumidor> <sha40> <modulo>
   ```

   - Verifica: `vendor/deno-utils/vendor.json` del consumidor tiene el SHA nuevo y los ficheros del módulo.
   - Si falla: si el SHA no existe en el repo, el script **no copia nada**: es un pin inventado. **PARAR**.

## Lo que NO se hace aquí

- **No** se toca el código de un consumidor desde aquí: cada uno lo cambia en su propio encargo.
- **No** se copian llaves, IPs, hosts ni rutas de secretos: el consumidor los pone en su config local.
- **No** se sube un pin sin que el módulo esté verde: el pin es una promesa verificada.

## Informe

```
RUNBOOK: destilar-utilidad-publica
MÓDULO: <dominio>
SHA: <sha40>
CONSUMIDORES ENCOLADOS: <n> (<lista>)
PRUEBAS: <n ok>/<n> (la real: <hecha|skipped por falta de llaves>)
ESCANEO DE SECRETOS: <limpio>
PASOS: <n ok>/8
RESULTADO: <OK|FALLO>
```
