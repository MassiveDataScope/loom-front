# loom-front

Base de front agnóstica para sistemas hechos con [loom](https://github.com/MassiveDataScope/loom-py):
es al front lo que `loom-kernel` es al back.

Consume el contrato HTTP de `loom.rest` (OpenAPI, cuerpo de error, `QuerySpec`, páginas offset/cursor,
JWT, `trace_id`) en dos formatos, JSON y Arrow IPC, y ofrece las piezas por capas para que cada producto,
o cada cliente, monte su propio front.

Estado: diseño. Aún no hay código publicado.

## Capas previstas

| Subpath | Qué da |
|---|---|
| `core` | `ApiError`, `QuerySpec`, `Page`, `TabularSource`, `TokenSource` (TS puro, sin dependencias) |
| `http` | Cliente tipado sobre `openapi-fetch`, `RestResource` (JSON) |
| `arrow` | Transporte y controlador de streams Arrow IPC |
| `query` | Integración con `@tanstack/query-core` |
| `testing` | Dobles en memoria y baterías de contrato |
| `react` | Provider y hooks |
| `ui` | Componentes accesibles y tematizables con `tokens.css` |

Consumidores previstos: periplo (sistema de UI) y beecrawl.
