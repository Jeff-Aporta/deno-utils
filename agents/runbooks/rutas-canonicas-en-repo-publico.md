---
title: Runbook: rutas canónicas en un repo público (sin filtrar la máquina)
Estado: vigente
Autor: Jeff Aporta
tags: [agentes, runbook, repo-publico, escaneo]
aliases: [rutas-canonicas, repo-publico-rutas]
---

# Runbook: rutas canónicas en un repo público (sin filtrar la máquina)

**Objetivo**: cuando cambien las rutas de los repos del estudio (por ejemplo, al pasar de la carpeta personal de
Dotfiles a la ruta canónica del meta-repo `dsh-full/agentes/<repo>`), dejar las referencias de los documentos **al
día y sin filtrar la máquina**, y que la puerta del repo siga en verde.

> **Este repo es PÚBLICO**: en su contenido no puede haber rutas absolutas de ninguna máquina, ni llaves, ni IPs,
> ni nombres de usuario del sistema. La puerta que lo vigila es `agents/scripts/escaneo-secretos.mjs` (tarea
> `deno task escaneo`), y la ejecuta `deno task publicar` antes de cada push.

## El fallo que motivó este runbook (7-dic-2026)

Un commit de «rutas canónicas» (`d630269`, y el que lo corrigió a `5ddb7e8` en el nombre de la carpeta) reescribió las
referencias de 5 documentos a rutas absolutas de Windows (`<unidad>:/<prefijo>/transversales/...`). El commit
anterior (`bcab61f`) ya las había quitado a propósito, con el mensaje «el runbook no lleva rutas de esta maquina
(el escaneo de secretos manda)».

El resultado: `deno task test:all` salió en rojo con 9 hallazgos de «ruta absoluta de Windows», y el push a un repo
público quedó parado. El arreglo no es tocar la prueba (la prueba está bien: describe el QUÉ, «este repo es
público»): es **arreglar el contenido**.

## Rutas

| Qué | Dónde |
|---|---|
| Este repo (la fuente) | el clon local de este repo (`dsh-full/agentes/deno-utils`) |
| La puerta | `agents/scripts/escaneo-secretos.mjs` (de este repo) |
| La tarea | `deno task escaneo` · la puerta entera: `deno task publicar` |
| La prueba que la vigila | `pruebas/escaneo.test.mjs` |

## Pasos

1. **Saber qué referencias cambiaron** (comparar con la ruta nueva):

   ```bash
   git grep -n -I -E '([A-Za-z]:/|Dotfiles|transversales)' -- .
   ```

   - Verifica: la lista son **todas** las referencias a rutas de máquina que hay en el repo (no solo las del
     fichero que estabas editando).
   - Si falla: si no sale nada, no hay nada que arreglar → el repo ya está limpio.

2. **Sustituir por una ruta RELATIVA al repo** (sin prefijo de máquina). En los documentos, la forma canónica es
   nombrar **la carpeta dentro del meta-repo**, no su ruta absoluta:

   | En vez de | Se escribe |
   |---|---|
   | la ruta absoluta del clon de este repo en el PC | `dsh-full/agentes/deno-utils` (o «el clon local de este repo») |
   | la ruta absoluta del clon de un `<consumidor>` | `<consumidor>` (o «el clon local del `<consumidor>`») |
   | la ruta del clon en la carpeta personal deDotfiles | `<repo>` |
   | la ruta del clon en la carpeta de trabajo del VPS | `<repo>` |

   - Verifica: `git grep -n -I -E '([A-Za-z]:/|Dotfiles|transversales)' -- .` sale **vacío** (salvo las URLs
     públicas permitidas, que el escáner ya acepta).
   - Si falla: si una ruta NO es de este repo (p. ej. la de un consumidor en su propia máquina), se deja como
     **texto descriptivo** («la carpeta del consumidor»), nunca como ruta absoluta.

3. **Pasar la puerta**:

   ```bash
   deno task escaneo
   ```

   - Verifica: sale «✔ escaneo de secretos: limpio» y el código de salida es 0.
   - Si falla: el script dice fichero y línea de cada hallazgo; se corrige el **documento**, no la prueba.

4. **Pasar el gate entero** (una sola vez, al final):

   ```bash
   deno task test:all
   ```

   - Verifica: `fail 0` y código de salida 0.
   - Si falla por el escaneo: es el paso 2 otra vez. Si falla por otra cosa: se mira ese fallo aparte.

5. **Actualizar el índice**: si se ha creado un runbook nuevo, se añade su fila a `AGENTS.md` y a
   `agents/runbooks/README.md` (el índice es exhaustivo: cero huérfanos).

   - Verifica: `grep -n 'rutas-canonicas-en-repo-publico' AGENTS.md agents/runbooks/README.md` sale en los dos.
   - Si falla: se completa la tabla del índice antes de cerrar.

## Informe

```
RUNBOOK: rutas-canonicas-en-repo-publico
REFERENCIAS CORREGIDAS: <n>
ESCANEO: limpio (0 hallazgos)
PRUEBAS: OK (<n> pruebas, 0 fallos)
RESULTADO: <OK|FALLO>
```

## Lo que nunca se hace aquí

- **Nunca** se relaja el escáner (ni se amplía la lista de permitidos para que pase una ruta de máquina).
- **Nunca** se borra ni se desactiva `pruebas/escaneo.test.mjs`: describe el QUÉ («este repo es público»).
- **Nunca** se escribe una ruta absoluta de máquina en este repo, ni siquiera «solo en un comentario».
