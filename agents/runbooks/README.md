---
title: Los runbooks (el CÓMO)
Estado: vigente
Autor: Jeff Aporta
tags: [agents, runbooks]
aliases: [runbooks]
---

# Los runbooks (el CÓMO)

Los **runbooks** describen el CÓMO: los encargos repetibles ya resueltos, con pasos numerados, verificación por paso y qué hacer si falla.

> El estándar completo vive en el repo `dsh-homogenize`: `agents/specs/estandar-homogenizacion.md`.

## Los runbooks

| Runbook | Para qué sirve |
|---|---|
| [actualizar-pin.md](actualizar-pin.md) | Llevar el módulo `free-ai` (u otro) a la última versión verificada en el repo del consumidor, dejando registrado el SHA que se usa. |
| [destilar-utilidad-publica.md](destilar-utilidad-publica.md) | Que una utilidad repetida en dos repos o más pase a vivir **una sola vez** en este repo público, y que cada consumidor la adopte por su cuenta. |
| [publicar-version.md](publicar-version.md) | Dejar una versión nueva de este repo (público) verificada, con su SHA publicado, para que los consumidores la puedan pinar. |
| [rutas-canonicas-en-repo-publico.md](rutas-canonicas-en-repo-publico.md) | Cuando cambien las rutas de los repos del estudio, dejar las referencias al día **sin filtrar la máquina** y con la puerta del repo público en verde. |
| [stt-consumidores.md](stt-consumidores.md) | Que el bot de WhatsApp y el de Telegram transcriban las notas de voz con la **misma** función y el **mismo** SHA pinado. |
