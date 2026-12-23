# Radar IA

PWA chica que junta los releases de tu stack de IA en un solo feed, en vez de
revisar cada changelog por separado. Instalable (Add to Home Screen), se
actualiza sola cada hora.

**Fuentes iniciales (10)** -- se gestionan desde la app (ver "Gestionar fuentes"):
- **GitHub Releases API**: OpenClaw, PaperClip, Hermes Agent, Ollama, n8n,
  Kimi Code, Gemini CLI.
- **RSS/Atom**: OpenAI (RSS oficial, filtrado a categoría "Product" -- es el
  blog general de la empresa, no un changelog, así que el filtro es
  heurística) y Claude Code (Atom oficial que Anthropic genera junto al
  CHANGELOG.md del repo -- ya es 100% señal, sin filtro).
- **Markdown crudo**: Claude, vía el `.md` de sus release notes oficiales en
  `platform.claude.com` (cubre lanzamientos de modelo y cambios de API/Console;
  no cubre Claude Apps ni Claude Code, que tienen sus propias release notes).

**Quedaron afuera:**
- **DeepSeek**: sus lanzamientos abiertos están repartidos en ~35 repos de
  GitHub sin un changelog único y persistente -- V4 salió en un repo nuevo,
  no como release del repo de V3.
- **Grok (xAI)**: su changelog real (`x.ai/build/changelog`) es una página
  HTML sin feed ni `.md` crudo confirmado. Armar un scraper para esa página
  implicaría adivinar su estructura real de HTML -- lo que ves si la
  visitás ya viene limpiado por herramientas de lectura, no es el markup
  real -- y ese tipo de parser se rompe apenas la rediseñan. No lo sumé por
  eso; si aparece un feed real, es el primer candidato.

Ver "Gestionar fuentes" y "Tipos de fuente" para el detalle.

## Stack

Next.js 16 (App Router, TypeScript). UI con el estilo "neutral admin"
compartido con AtomiCRM, Content Foundry y Signal Relay (sidebar + top bar +
status bar, bottom nav en mobile, light/dark): port en CSS plano de la guía,
sin Tailwind, en `app/globals.css`. Iconos `lucide-react`; fuentes Geist y
Geist Mono locales (`app/fonts/`, vía `next/font/local`). El feed en sí no
usa base de datos: se resuelve server-side, con revalidación cada 1h (ISR). Notificaciones push sí usan una base de datos
(Neon) -- ver esa sección.

## Login

Todo el sitio pide ingresar con Google, igual que Signal Relay y Content
Foundry: mismo módulo (`lib/auth/googleSession.ts`, copia del de esos repos),
mismo cliente OAuth que AtomiCRM, y solo entran los emails de
`ADMIN_EMAILS` (se revisa en cada request: sacar un email corta su sesión).
La sesión es una cookie firmada (`ri_session`, 7 días). `proxy.ts` deja
pasar sin sesión solo `/login`, `/auth/*`, `/api/cron/*` (tiene su propio
`CRON_SECRET`) y los archivos que la PWA necesita (manifest, SW, íconos).

Variables: `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`SESSION_SECRET`, `ADMIN_EMAILS` (ver `.env.example`). En Google Cloud
Console, el cliente OAuth tiene que tener registrado el redirect URI
`https://radar-ia.cadenceridge.com/auth/google/callback`. Sin las variables,
el login muestra "no está configurado" y no deja entrar a nadie.

## Correr local

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`. Para tener fuentes editables local, poné en
`.env.local` un `DATABASE_URL` de una base que no sea la de producción (hay un
proyecto Neon `radar-ia-dev` para esto). Sin `DATABASE_URL` la app usa las
fuentes por defecto, de solo lectura.

## Gestionar fuentes

Pantalla **Gestionar fuentes** (barra lateral, o "Fuentes" en la barra de
abajo en el celular): agregar, pausar/reanudar, renombrar/cambiar color y
quitar.

- Viven en la tabla `sources` de Neon (`lib/sourcesStore.ts`). La primera vez
  que la tabla no existe se crea y se siembra con `DEFAULT_SOURCES`
  (`lib/sources.ts`); después la tabla manda (borrar todo no las trae de vuelta).
- **Agregar** acepta dos tipos: GitHub (`owner/repo` o URL del repo; tiene que
  tener Releases) y RSS/Atom (URL del feed, o de una página que lo enlace con
  `<link rel="alternate">`). Se prueba antes de guardar (`/api/sources/preview`)
  y lo que la fuente ya publicó se marca como visto, para que el push del día
  siguiente no lo anuncie como nuevo.
- **Incluir prereleases** (solo GitHub, apagada por defecto): si está apagada,
  el feed omite lo que GitHub marca como prerelease y los tags o nombres con
  canary, nightly, preview, alpha, beta, rc o dev como segmento separado. Se
  guarda como `includePrereleases` en `config`; si falta, vale apagada. Cambiarla
  no avisa releases viejos: el cron recuerda en `source_filter_state` con qué
  opción corrió y, si cambió, marca como visto en silencio lo publicado antes de su
  última corrida.
- **Pausar** deja la fuente guardada pero fuera del feed, del cron y de los
  avisos. Al reanudarla, lo que publicó mientras estaba pausada puede llegar
  como aviso.
- Cada cambio revalida `/` y `/api/changelog`: se ve enseguida.
- API: `GET/POST /api/sources`, `PATCH/DELETE /api/sources/:id`. Exige sesión
  (el proxy y además la ruta) y `Origin` del mismo sitio en escrituras.
- `markdown` y `categoryFilter` no se cargan desde la pantalla: son para casos
  puntuales y se definen a mano (abajo).

## Buscador y guardados

- **Buscador** (tecla `/`): por fuente, título, versión y texto; todas las
  palabras tienen que aparecer, sin importar mayúsculas ni acentos. Filtra al
  instante lo que está en pantalla y `/api/search` suma los que coinciden por
  sus notas completas. Busca dentro de la vista y la fuente elegidas.
- **Guardados**: por cuenta, en `saved_items` (Neon), con una copia del
  lanzamiento y sus notas para que sobreviva a los 5 por fuente y los 3 meses
  del feed. Lo quitado se borra de verdad a los 30 días.

## Leído y notas

- **Leído** se guarda por cuenta en `read_items` (Neon) y se comparte entre
  dispositivos. Cada navegador guarda además una copia y una cola de cambios
  (`app/use-read-state.ts`): sin conexión sigue andando y sincroniza al volver.
  La primera vez sube lo que ese navegador ya tenía leído.
- **Notas**: un clic abre el panel con las notas completas (`/api/notes`);
  Ctrl/Cmd + clic abre el original. El HTML de terceros se descarta.

## Resumen con IA

El botón **Resumir** del panel de notas genera un resumen en español y separa lo
que puede romper algo al actualizar. Usa la API de Claude (paga) y solo se llama
al tocar el botón: el resultado queda en `release_summaries` (Neon), lo
comparten todas las cuentas y no se vuelve a pagar, ni aunque se toque a la vez
en dos dispositivos. Si las notas se editan después, el resumen no cambia.

- `ANTHROPIC_API_KEY`: se crea en la [consola de Claude](https://platform.claude.com/)
  y necesita crédito en la cuenta, que es aparte de una suscripción de claude.ai.
  Sin la variable, el botón avisa que falta y el resto de la app sigue igual.
- `SUMMARY_MODEL` (opcional): por defecto `claude-opus-5-6`, que cuesta unos
  US$0,02 por release chico y US$0,20 por uno de 100.000 caracteres (estimado).
  `claude-haiku-5-5` cuesta unas 40 veces menos.
- Las notas de más de 400.000 caracteres no se resumen. Cada llamada deja en el
  log los tokens usados.

## Tests y lint

`npm test` (runner de Node, sin dependencias; necesita Node 22.18 o más) y
`npm run lint` (ESLint). GitHub Actions corre las dos cosas y el build en cada
push (`.github/workflows/ci.yml`); avisa si algo falla, pero no frena el deploy de
Vercel.

## Tipos de fuente (detalle)

Los tres tipos que entiende `lib/fetchChangelog.ts`. En la tabla `sources`,
`id`, `kind`, `label` y `color` son columnas y el resto va en `config` (JSONB):
para un caso que la pantalla no cubre (markdown, `categoryFilter`), insertá la
fila a mano con esa forma.

- **`kind: "github"`** -- un repo público con Releases. Agregá `owner`,
  `repo` (los de `github.com/<owner>/<repo>`) y un color. `includePrereleases: true` es
  opcional. `lib/githubReleases.ts` filtra prereleases, después descarta tags
  móviles ("stable", "v2") con las mismas notas que una versión X.Y.Z, y recién
  ahí corta en 5. Lee páginas de 20 releases, hasta 5 por repo.
- **`kind: "rss"`** -- un feed RSS 2.0 o Atom. Agregá `url`, un color, y
  `format: "atom"` si corresponde (default es RSS 2.0). Si el feed mezcla
  contenido que no es release (como el de OpenAI), sumá
  `categoryFilter: ["categoria1", ...]` con las categorías reales del feed
  (mirá el XML crudo para saber cuáles usa).
- **`kind: "markdown"`** -- el `.md` crudo de una página de docs. Antes de
  scrapear HTML a ciegas, probá agregar `.md` al final de la URL de la
  página -- plataformas de docs tipo Mintlify lo exponen así (confirmalo
  con `curl`, no asumas: no todas las empresas usan Mintlify, y ni todas las
  que lo usan lo tienen habilitado). Por ahora `format` solo soporta
  `"dated-bullets"` (`### <fecha>` seguido de bullets con `*`, verificado
  contra Claude) -- si sumás una fuente con otra estructura, hace falta un
  parser nuevo en `lib/fetchChangelog.ts`, no reusar este a ciegas.

Si una fuente no tiene Releases de GitHub, ni RSS/Atom, ni un `.md` crudo --
solo HTML de una página sin ninguno de esos atajos -- hace falta scrapear
HTML de verdad contra el markup real (pedirlo con `curl`/`fetch` crudo, no
con una herramienta que ya lo limpia). Es más frágil que el resto y no está
implementado.

## Rate limit de GitHub

La API de GitHub sin autenticar permite 60 requests/hora por IP. Con 7 de
las 10 fuentes usando esa API y revalidación cada hora, en uso normal esto
alcanza: cada repo gasta 1 o 2 requests por actualización (hasta 5 si casi todo
lo que publica son prereleases). Ojo: cada cambio en Fuentes también actualiza. Si en producción empezás a ver "no se pudo cargar"
seguido (Vercel comparte rangos de IP entre proyectos), generá un
[token personal](https://github.com/settings/tokens) sin scopes especiales
(alcanza con acceso de lectura a repos públicos) y agregalo en Vercel como
variable de entorno `GITHUB_TOKEN`. Sube el límite a 5000/hora.

## Se borran solas las noticias viejas

Cualquier item de más de 3 meses se descarta en el servidor antes de armar
el feed (`MAX_AGE_MONTHS` en `lib/fetchChangelog.ts`). No es una config de
UI a propósito -- es lo que pediste, y tocar un solo número alcanza si en
algún momento lo querés distinto.

## Notificaciones push

Aviso del sistema operativo cuando hay algo nuevo -- no hace falta tener la
app abierta ni el celular "corriendo" nada en segundo plano; el chequeo lo
hace el servidor y el aviso llega como cualquier notificación push.

Necesita 3 variables de entorno que no vienen solas. Dos te las paso yo
directo (no van commiteadas al repo público -- son secretas):

- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` -- el par de claves
  que autentican el envío. No dependen de ninguna cuenta ni proveedor, es
  el protocolo Web Push en sí (estándar, gratis, lo genera cualquiera con
  la librería `web-push`).
- `CRON_SECRET` -- string random que asegura que solo el cron de Vercel
  pueda disparar el chequeo (Vercel lo manda solo como header cuando existe
  esta variable).

Lo único que tenés que crear vos (gratis, sin tarjeta):

- **Neon** (Postgres), para guardar tu suscripción y qué ya se te avisó. En
  el dashboard de Vercel: Project → Storage → Connect Store → Neon (elegí
  tu cuenta/proyecto existente, o creá uno nuevo -- plan Free alcanza de
  sobra para esto). Al conectarlo, Vercel agrega sola la variable
  `DATABASE_URL`. Las tablas (`push_subscriptions`, `seen_items`) se crean
  solas la primera vez que la app las necesita -- no hay que correr ningún
  SQL a mano.

Con las 4 variables puestas en Vercel, redeploy. Entrá a la app y tocá
"activar notificaciones" arriba a la derecha del header.

**Cada cuánto chequea:** cada hora entre las 8 y las 23 de Argentina, con un
GitHub Action gratuito (`.github/workflows/check-releases.yml`; a la noche no
avisa, junta todo para la mañana). Llama a `/api/cron/check` con un token que
firma GitHub (OIDC), así que no hay que cargar ningún secreto: el endpoint solo
acepta ese workflow, de este repo, en `main` (`lib/auth/githubOidc.ts`). El cron
diario de Vercel (`vercel.json`, 13:00 UTC) queda de respaldo. Ojo: GitHub
desactiva los workflows programados tras 60 días sin actividad en un repo
público; se reactiva desde la pestaña Actions.

**Silenciar una fuente:** la campana en Gestionar fuentes (`notify` en
`config`; si falta, avisa). Sigue en el feed y, al reactivarla, no avisa lo que
salió mientras estaba silenciada.

**iPhone:** Apple exige que la PWA esté agregada a la pantalla de inicio
(Compartir → Agregar a inicio) para que el push funcione -- no anda desde
una pestaña de Safari suelta. Android/Chrome no tiene esa restricción.

## Deploy

Pensado para Vercel: importá el repo en vercel.com/new, sin configuración
adicional. El `GITHUB_TOKEN` de arriba es opcional.

**Usá siempre la URL de producción, no una de deployment.** Cada
deployment (cada push) tiene su propia URL única, y a veces Vercel te
lleva ahí directo desde el dashboard (botón "Visit" al lado de un
deployment puntual). El service worker, el estado de "instalada" como PWA,
y el permiso de notificaciones quedan atados al origen exacto -- entrar
por una URL de deployment distinta cada vez es, para el navegador, un
sitio nuevo cada vez. La URL estable es **https://radar-ia.cadenceridge.com** (CNAME DNS-only
en Cloudflare hacia Vercel, igual que `scout` y `book`) -- esa es la que se
instala y se guarda como favorita.
