# loom-front

Base de front agnóstica para sistemas hechos con [loom](https://github.com/MassiveDataScope/loom-py):
es al front lo que `loom-kernel` es al back.

Consume el contrato HTTP de `loom.rest` en dos formatos, JSON y Arrow IPC, y ofrece piezas por capas para que
cada producto, o cada cliente, monte su propio front. No importa nada de ningún producto.

## Instalación

El paquete se publica en GitHub Packages. En el proyecto consumidor, un `.npmrc`:

```ini
@massivedatascope:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

`NODE_AUTH_TOKEN` es un token con el permiso `read:packages` (en CI, el `GITHUB_TOKEN` del workflow basta si el
repositorio tiene acceso al paquete). Después:

```sh
npm install @massivedatascope/loom-front
```

Solo ESM. Los tipos se resuelven con `moduleResolution` `Bundler`, `Node16` o `NodeNext`.

## Capas

Cada capa es un subpath. Las dependencias de cada una son peers opcionales: quien solo usa JSON no instala
Arrow ni React.

| Subpath | Qué da | Necesita |
|---|---|---|
| `core` | `ApiError` (el único error que ven las pantallas), `Violation`, los puertos `TokenSource` y `CsrfTokenSource`, `CLIENT_ERROR_CODES`; `NoticeCenter` y `Notice`, la cola de avisos (ver «Avisos») | nada |
| `http` | `LoomClient<Paths>` sobre `openapi-fetch`, con credenciales seguras (ver Seguridad); `CookieCsrfTokenSource` | `openapi-fetch` (incluida) |
| `arrow` | `ArrowStreamReader`, `ResultBuffer`, `CellFormatter`, el puerto `ArrowQueryTransport` y `ArrowQueryController` | `apache-arrow` |
| `react` | `useQuerySession` | `react` |
| `ui` | Componentes accesibles (`Button`, `Dialog`, `Tabs`, `ErrorNotice`, `NoticeRegion`, `TypeBadge`, `Icon`…), `Column`/`ColumnType`, `ThemePreference` | `react` |
| `grid` | `ResultsGrid`, tabla virtualizada sobre un `ResultBuffer` | `react`, `@tanstack/react-virtual` |
| `testing` | Dobles en memoria y baterías de contrato de los puertos que implementa el consumidor (ver «Probar tus adaptadores») | `vitest`, `apache-arrow` |
| `tokens.css`, `styles.css` | Tokens de diseño neutros y los estilos de los componentes | — |

La librería no trae vocabulario de ningún producto. `Icon` dibuja el trazado SVG que recibe en `path`; los
iconos de cada producto y sus componentes propios viven en el producto.

### El estado de una consulta Arrow es del producto

`QueryStatus` es el mínimo que entiende la librería: `state`, `rows`, `isTruncated` y `error`. El puerto
`ArrowQueryTransport<TStatus>`, `ArrowQueryController<TStatus>` y `useQuerySession<Resource, TStatus>` aceptan
un estado propio que lo amplía, y la ejecución completada lo devuelve entero en `status`:

```ts
interface MyQueryStatus extends QueryStatus {
  readonly bytes: number;
}

class MyQueryTransport implements ArrowQueryTransport<MyQueryStatus> {
  // start, status (resuelve un MyQueryStatus) y cancel
}

// En la pantalla, con la ejecución completada:
if (execution.kind === "completed") show(execution.status.rows, execution.status.bytes);
```

## Ejemplo: una API loom y su error de validación

`paths` lo genera `openapi-typescript` a partir del contrato que publica la API. Cualquier respuesta que no sea
2xx llega como `ApiError`, con el mensaje, las violaciones por campo y el `trace_id` del cuerpo de error de loom.

<!-- readme-example:start -->
```tsx
import { useState } from "react";
import { ApiError } from "@massivedatascope/loom-front/core";
import { LoomClient } from "@massivedatascope/loom-front/http";
import { Button, ErrorNotice } from "@massivedatascope/loom-front/ui";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });

export function CreateTable() {
  const [error, setError] = useState<ApiError | null>(null);

  async function create() {
    try {
      await client.api.POST("/tables", { body: { name: "orders" } });
      setError(null);
    } catch (failure) {
      setError(ApiError.from(failure, "request_failed"));
    }
  }

  return (
    <>
      <Button onClick={create}>Create table</Button>
      {error ? <ErrorNotice title="Could not create the table" error={error} /> : null}
    </>
  );
}
```
<!-- readme-example:end -->

Este bloque es el mismo fichero que ejecuta `tests/docs/readme-example.test.tsx` contra una API simulada que
responde un 422 de loom: si el ejemplo deja de funcionar, falla el test.

## Estilos, tema y marca

Importa los dos CSS en este orden y, después, los tokens del producto, que sobrescriben los nombres neutros:

```ts
import "@massivedatascope/loom-front/tokens.css";
import "@massivedatascope/loom-front/styles.css";
import "./brand/tokens.css"; // opcional: los valores de marca sobre los mismos nombres --nt-*
```

Los nombres de los tokens (`--nt-color-*`, `--nt-space-*`…) son el contrato. Los valores por defecto son
neutros: grises puros, fuentes del sistema y un acento cuyo tono respetan los tests de contraste.

El tema (claro, oscuro o el del sistema) lo guarda `ThemePreference` tras el puerto `PreferenceStore`:

```ts
import { LocalStoragePreferenceStore, ThemePreference } from "@massivedatascope/loom-front/ui";

export const theme = new ThemePreference(new LocalStoragePreferenceStore(), "mi-producto.theme");
theme.apply(theme.load());
```

Para que el tema elegido no parpadee al cargar, `theme.bootstrapSnippet()` devuelve el código de un `<script>`
en línea para el `<head>`. Es constante para una clave dada, así que bajo una CSP estricta se permite por su
hash (`script-src 'sha256-…'`) o con un `nonce`, nunca con `unsafe-inline`.

## Avisos

Un aviso le dice a la persona que algo ha terminado o ha fallado, sin quitarle el foco. El producto decide qué
hechos avisa y con qué texto: la librería no trae ningún texto de aviso ni lanza avisos por su cuenta.

<!-- readme-notices-example:start -->
```tsx
import { NoticeCenter } from "@massivedatascope/loom-front/core";
import { Button, NoticeRegion } from "@massivedatascope/loom-front/ui";

export const notices = new NoticeCenter();

export function App() {
  return (
    <>
      <Button onClick={() => notices.notify({ tone: "success", title: "Export ready" })}>Export</Button>
      <NoticeRegion center={notices} />
    </>
  );
}
```
<!-- readme-notices-example:end -->

Este bloque es `tests/docs/readme-notices-example.tsx`, que `tests/docs/readme-notices-example.test.tsx` monta y
comprueba.

- **El centro** (`NoticeCenter`) es el dueño de la cola. No necesita React: se crea una vez en la composición del
  producto y cualquier código llama a `notify`, `dismiss` o `clear`. `notify` con un `id` que ya está en la cola
  actualiza ese aviso en su sitio.
- **Una zona por centro.** `NoticeRegion` se monta una vez, antes del primer aviso. Una segunda zona sobre el
  mismo centro no dibuja nada, y toma el relevo si la primera se desmonta.
- **Tonos y caducidad.** `info` y `success` se van solos a los 6 s (`defaultDurationMs` o `durationMs`, nunca
  menos de 5 s). `warning`, `error` y cualquier aviso con acción se quedan hasta que alguien los cierra. Solo
  `error` interrumpe al lector de pantalla.
- **Tiempo para leer.** El tiempo no corre con el puntero o el foco en la zona, con la pestaña oculta, con un
  diálogo modal abierto ni sin zona montada. Un aviso que llega con un diálogo modal abierto espera y se muestra al
  cerrarlo.
- **Límite.** Se ven como mucho `maxVisible` avisos (3 por defecto). Los demás esperan y entran en orden.
- **Teclado.** `F8` solo, sin Ctrl, Alt ni Meta y sin un diálogo modal abierto, lleva el foco al aviso más reciente
  (prop `hotkey` para cambiarlo). `Escape` cierra el que tiene el foco y no llega a los atajos de la página. Al
  cerrarse, el foco pasa al siguiente aviso o vuelve a donde estaba.
- **Móvil.** La zona se separa de los bordes lo que pida la zona segura del dispositivo (la muesca, la barra de
  inicio), y nunca menos de lo habitual. Para que el navegador dé esas medidas, la página anfitriona tiene que
  declarar `viewport-fit=cover`: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
  Sin ello valen 0 y la zona queda como en escritorio. Donde el puntero es un dedo (`pointer: coarse`), el botón de
  cerrar y la acción miden al menos 44 px (`--nt-size-touch`).
- **Acción.** `action: { label, onSelect }` añade un botón. Al activarlo se llama a `onSelect` y el aviso se
  cierra; si `onSelect` lanza, el aviso sigue abierto.

Las etiquetas de la zona vienen en inglés (`DEFAULT_NOTICE_LABELS`) y se sustituyen con la prop `labels`:
`region` («Notifications»), `close` («Close»), `tones` (el nombre de cada tono) y `announce`, la función que
compone lo que oye el lector de pantalla («tono: título. detalle» por defecto), porque el orden y la puntuación
cambian con el idioma:

```tsx
<NoticeRegion
  center={notices}
  labels={{
    region: t("notices.region"),
    close: t("notices.close"),
    tones: { info: t("tone.info"), success: t("tone.success"), warning: t("tone.warning"), error: t("tone.error") },
    announce: (tone, title, detail) =>
      detail === undefined ? t("notices.announce", { tone, title }) : t("notices.announceWithDetail", { tone, title, detail }),
  }}
/>
```

## Idioma de los valores

Sin más, la rejilla muestra cada valor con su texto exacto. Para que los números y las fechas sigan el idioma de la
persona, el producto crea el `CellFormatter` con su `locale` (etiqueta BCP 47) y, si quiere, un `timeZone` (zona IANA)
y se lo da al `ResultBuffer`:

<!-- readme-locale-example:start -->
```ts
import { CellFormatter, ResultBuffer } from "@massivedatascope/loom-front/arrow";

const locale = "es-ES";
const timeZone = "Europe/Madrid";

export const buffer = new ResultBuffer({ formatter: new CellFormatter({ locale, timeZone }) });
```
<!-- readme-locale-example:end -->

Este bloque es `tests/docs/readme-locale-example.ts`, que `tests/docs/readme-locale-example.test.ts` ejecuta y
comprueba.

- **Qué cambia.** Solo lo que se ve de los números, las fechas y las marcas de tiempo. El texto, los booleanos, el
  binario, las listas y las estructuras (y lo que llevan dentro), la hora del día, la duración y el intervalo salen
  como siempre.
- **Números sin agrupar.** `1234567` sale `1234567` en todos los idiomas: una rejilla de resultados enseña
  identificadores y años, no cantidades. Ningún número pierde dígitos. Un decimal enseña la escala de su tipo
  (`10,50`). Un número que `Intl` no puede dar sin redondearlo (más de 100 decimales) sale con su texto exacto.
- **Fechas** en la forma media del idioma (`1 jul 2026`; con hora, `1 jul 2026, 12:00:00`). Una fecha de día nunca
  cambia de día. Una marca de tiempo con zona en su tipo es un instante y se muestra en `timeZone`; sin `timeZone`,
  en UTC. Una marca sin zona y una fecha en milisegundos se muestran tal como están guardadas. El resultado no
  depende de la zona del equipo.
- **La copia y el detalle son exactos.** `fullText()` devuelve siempre el texto sin idioma (`1234.5`, el ISO en
  UTC), se recorte o no la celda.
- **Errores.** Un `locale` o un `timeZone` no válidos lanzan `RangeError` al construir, y el mensaje dice cuál.
- **Coste.** Los formateadores de `Intl` se construyen una vez (los decimales, una vez por escala), no por celda.

Esto no traduce los textos: eso sigue con etiquetas, como en el resto de la librería. Los recuentos y los tamaños
(«1.234 filas», «2,5 MB») son del producto.

## Probar tus adaptadores

Cada puerto que implementa el consumidor tiene en `@massivedatascope/loom-front/testing` una batería de
contrato: las mismas reglas que pasan los adaptadores y los dobles de la librería, en una función que se llama
desde un test de Vitest con una factoría de tu adaptador.

| Puerto | Batería | Doble en memoria |
|---|---|---|
| `TokenSource` (modo bearer) | `describeTokenSourceContract(name, (token) => source)` | `MemoryTokenSource` |
| `CsrfTokenSource` | `describeCsrfTokenSourceContract(name, (token) => source)` | `MemoryCsrfTokenSource` |
| `PreferenceStore` | `describePreferenceStoreContract(name, () => store)` | `MemoryPreferenceStore` |
| `ArrowQueryTransport` | `describeArrowQueryTransportContract(name, (scenario) => transport)` | `ScriptedArrowQueryTransport` |

Un `PreferenceStore` propio sobre `sessionStorage`, probado con su batería:

<!-- readme-testing-example:start -->
```ts
import { beforeEach } from "vitest";
import { describePreferenceStoreContract } from "@massivedatascope/loom-front/testing";
import { SessionStoragePreferenceStore } from "./session-storage-preference-store";

beforeEach(() => sessionStorage.clear());

describePreferenceStoreContract("SessionStoragePreferenceStore", () => new SessionStoragePreferenceStore());
```
<!-- readme-testing-example:end -->

Este bloque es `tests/docs/readme-testing-example.test.ts`, que se ejecuta con el resto de los tests.

La batería del transporte Arrow pasa a tu factoría un `TransportScenario`:

- la petición esperada (`request`: el SQL y `maxRows`) y el id que da el servidor (`queryId`);
- el esquema, los lotes y el estado final;
- si toca, tras cuántos lotes se rompe el flujo (`failAfter`).

La factoría monta tu transporte contra un servidor falso que sirve ese escenario por tus rutas. El servidor
responde **solo** a esa petición y a ese id, y rechaza cualquier otro: así la batería comprueba que tu
transporte envía el SQL, el límite y el id que recibe, también en `cancel`, que debe rechazar si el servidor lo
rechaza (quien lo llama ignora ese fallo, pero el transporte no se lo traga). Comprueba también el esquema, el
orden de los lotes, la cancelación por `AbortSignal` (en `start`, durante el flujo y en `status`), el flujo roto
y el estado una vez leído el flujo.
Cada caso tiene un tiempo máximo de 2 s: un flujo que no termina falla en vez de colgar la ejecución.

Los dobles sirven también para probar tus pantallas sin red. `ScriptedArrowQueryTransport<TStatus>` acepta el
estado propio del producto y, con sus opciones, retiene los arranques (`holdStarts`, que suelta
`releaseStart()`) y los flujos (`holdStreams`). Cada flujo abierto queda en `transport.streams`, y el test lo
alimenta con `streams[i].emit(batch)`, `fail(error)` y `end()` para ordenar las carreras que quiera probar.

La entrada `testing` importa `vitest`, así que solo la cargan los tests: ninguna entrada de producción la
importa. En un monorepo con workspaces de npm, si loom-front queda instalado en la raíz y `vitest` en el
paquete de la aplicación, `testing.js` no encuentra `vitest`. Se resuelve haciendo que Vitest procese la
librería:

```ts
// vite.config.ts (o vitest.config.ts) de la aplicación
export default defineConfig({
  test: { server: { deps: { inline: ["@massivedatascope/loom-front"] } } },
});
```

## Regla de la casa: cada lógica tiene un dueño

La lógica vive en el objeto que tiene los datos. Una función de nivel de módulo solo se admite por uno de estos
motivos, y un test de arquitectura (`tests/architecture/loose-functions.test.ts`) lo vigila:

- **pura** sobre datos primitivos o ajenos;
- **framework**: un componente (`UpperCamelCase`) o un hook (`use…`) en `react/`, `ui/` o `grid/`, o un
  callback que exige una librería;
- **composición**: monta varios objetos y no pertenece a ninguno.

Una función suelta nueva se registra en `ALLOWED_LOOSE_FUNCTIONS` (`tests/architecture/loose-functions.ts`),
con su fichero, su motivo y una línea que lo justifique. Las fronteras entre capas las declara `LAYERS` en
`eslint.config.js`: una capa solo importa lo que tiene declarado.

## Seguridad

Resumen de las decisiones; el detalle está en la arquitectura (§4.5).

### Modo BFF (recomendado)

- El navegador nunca tiene access ni refresh tokens: solo la cookie de sesión del BFF, con `__Host-`,
  `HttpOnly`, `Secure` y `SameSite=Lax` o `Strict`. El BFF hace OAuth como cliente confidencial.
- `LoomClient` se configura sin `tokenSource`, con `credentials: "same-origin"` (el valor por defecto).
- Anti-CSRF por doble envío firmado: el BFF emite `__Host-loom-csrf`, legible por JS y ligado a la sesión con
  HMAC; `CookieCsrfTokenSource` la lee y `LoomClient` la envía en `X-CSRF-Token`, solo en POST, PUT, PATCH y
  DELETE y solo al mismo origen.

```ts
const client = new LoomClient<paths>({ baseUrl: "/api/v1", csrf: { source: new CookieCsrfTokenSource() } });
```

### Modo bearer (sin BFF)

- Authorization Code con PKCE S256 (RFC 9700), nunca el flujo implícito. Lo implementa el consumidor en su
  `TokenSource`, con la librería OIDC de su proveedor: loom-front no implementa OAuth ni guarda tokens.
- El token vive solo en memoria: nunca en `localStorage`, `sessionStorage`, IndexedDB, una cookie legible por
  JS ni la URL. `TokenSource.loadToken()` se consulta en cada petición.
- Sin token anti-CSRF: el navegador no añade `Authorization` por sí solo.

### Qué garantiza `LoomClient`

- El token y el token CSRF solo viajan al origen de `baseUrl`, comparado con el algoritmo WHATWG sobre la URL
  ya resuelta, nunca con patrones de texto (la lección del CVE-2025-66035 de Angular).
- Una petición con credencial o con token CSRF nunca sigue una redirección, la ponga `LoomClient` o el
  llamante.
- Un parámetro de ruta que no es un primitivo (o un array de primitivos), o que acabaría en `.` o `..` (también
  codificado como `%2e`), se rechaza (`invalid_path_parameter`): convertiría la petición en otra ruta.
- Un `baseUrl` con query, fragmento o credenciales en la URL se rechaza al construir el cliente.
- Un token que no es un token de cabecera bien formado no se envía (`credentials_unavailable`).
- Los errores no contienen secretos: `ApiError` no copia cabeceras de la petición, y un fallo de la
  `TokenSource` o de la `CsrfTokenSource` sale sin su causa.
- El cuerpo de un error se lee como mucho hasta 64 KiB; `Retry-After` se acepta solo con su gramática y hasta
  un día.
- `http:` se acepta para redes internas de confianza (una VPC); en cualquier otra, el token debe viajar por
  `https:` (RFC 6750 §5.3). En modo BFF sobre `http:` no hay cookie `__Host-` (exige `Secure`), así que las
  peticiones que cambian estado fallan cerradas: no se arregla quitando el prefijo.

Límites que conviene conocer:

- La frontera es el origen, no la ruta base: cualquier ruta del origen de `baseUrl` recibe el token. La API debe
  tener un origen propio, no compartir host con otros servicios tras un balanceador por rutas.
- Las garantías valen mientras la petición use el `fetch` y el `pathSerializer` del cliente; pasar cualquiera de
  los dos por petición (opción de openapi-fetch) se las salta.
- `ApiError.fields` solo filtra claves de prototipo en el primer nivel: si se fusiona en profundidad, que sea con
  una función que ignore `__proto__`.
- `openapi-fetch` está fijado a una versión exacta porque las guardas dependen de su comportamiento: cada
  subida se revisa como un cambio de seguridad.

El lint prohíbe `eval`, `new Function`, `dangerouslySetInnerHTML`, `innerHTML` y demás sumideros de HTML,
IndexedDB y Cache Storage, el almacenamiento del navegador fuera de `ui/preference-store.ts` y `document.cookie`
fuera de `http/cookie-csrf-token-source.ts`. Es una barandilla, no una frontera: una revisión sigue haciendo
falta.

### Lo que debe hacer el servidor

- Cabeceras: CSP sin `unsafe-inline` ni `unsafe-eval`, `Strict-Transport-Security`, `X-Content-Type-Options:
  nosniff`, `Referrer-Policy` y `frame-ancestors`.
- BFF: comparar la cookie y la cabecera CSRF (HMAC ligado a la sesión) y rechazar con
  `Sec-Fetch-Site: cross-site` los métodos que cambian estado.
- Tokens de vida corta y revocados al cerrar sesión.

### Trazabilidad

| Medida | ISO/IEC 27001:2022 A. | OWASP / IETF |
|---|---|---|
| BFF o PKCE, nada de flujo implícito | 8.5 | RFC 9700; OAuth 2.0 for Browser-Based Apps |
| Token solo en memoria, solo a su origen, nunca en la URL, sin redirecciones | 8.5, 8.24 | ASVS (tokens, front web); cheat sheet de sesión |
| Rechazo de parámetros de ruta no primitivos o `.`/`..`, de `baseUrl` con query o credenciales, y de tokens mal formados | 8.9, 8.26, 8.28 | ASVS (validación de entrada); OWASP Top 10 A01, A05 |
| CSRF: doble envío firmado en modo BFF; nada en bearer | 8.26, 8.28 | Cheat sheet de CSRF (doble envío firmado, Fetch Metadata) |
| Errores sin secretos; cuerpos de error acotados | 8.28 | ASVS (manejo de errores, recursos) |
| Sin HTML ni JS dinámico; compatible con CSP | 8.26, 8.28 | ASVS (front web); cheat sheet de CSP |
| Auditoría de dependencias, lockfile, acciones fijadas por SHA | 8.25, 8.28 | ASVS (configuración y dependencias) |
| Revisión de seguridad antes de publicar | 8.25, 8.29 | — |

## Desarrollo

```sh
npm ci
npm run lint && npm run typecheck && npm test   # unit, contrato y arquitectura
npm run build && npm run test:dist              # el paquete tal como se distribuye
npm run test:e2e                                # playground con Playwright y axe: escritorio, y los avisos en dos móviles
```

Los e2e usan Chromium y WebKit: `npx playwright install chromium webkit` la primera vez.

Consumidores: periplo (sistema de UI) y beecrawl.
