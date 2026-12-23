# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product

**Rentaree** — web app to rent and list properties in **Quebec, Canada**. The differentiator: every
listing shows photos, a **3D walkthrough (Matterport embed)** and the **real dimensions of each room**,
extracted from the scan itself. A 3D scanning service is also offered to property owners.

## Commands

- `npm start` / `ng serve` — dev server at `http://localhost:4200` (development config, no optimization, source maps).
- `npm run build` / `ng build` — production build to `dist/rentaree-quebec-canada-a18-v01` (production is the default configuration).
- `npm run watch` — incremental development build with `--watch`.
- `npm test` / `ng test` — unit tests via Karma + Jasmine in Chrome, watching. Run a single spec with a
  fdescribe/fit focus or `ng test --include='**/name.spec.ts'`.
- `npm run test:ci` — the same tests once, in `ChromeHeadlessCI` (headless, `--no-sandbox`, defined in
  [karma.conf.js](karma.conf.js)). Use this one from an agent shell: it exits.
- `node scripts/verificar-i18n.mjs` — checks the translations (see i18n below).
- `node scripts/esquema-base.mjs` — regenerates the baseline schema from production (see the Supabase section).
- `npm run test:funciones` — the Edge Function's tests, in Node (see the Supabase section).
- Scaffolding: `ng generate component features/<area>/<name>` (project prefix is `app`).

**After any change, run `ng build` and fix the errors before considering the task done.** There is no linter
configured, so the compiler is the main automated check; the production build also fails on bundle budgets
(initial > 1 MB, component styles > 10 kB — worth knowing before adding a heavy dependency).
- The initial bundle is about 425 kB (110 kB transferred): Angular, zone.js, rxjs, Transloco and the bootstrap. The
  only expected warning is "maplibre-gl is not ESM"; any other warning is new.
- supabase-js (about 270 kB) is not in it: it is loaded lazily (see `SupabaseService` below). Until 2026-12-22 it
  was, and the initial bundle weighed 640 kB.

**Tests and CI (since 2026-12-22).**
- The specs cover the pure helpers and the rules that are easy to break unnoticed: `rutaVolver()`, the guards, the
  tour allowlist, `saveDimensions()`/`saveTours()`/`assignScanner()` and `PropertyService.buscar()`/`nearby()` (against a
  fake Supabase client), `layoutRooms()`, the date adapter, the formatting, the scanner panel's two save buttons, the
  admin's audit log (how each row is named and translated, "Voir plus", a failed load) and the lazy Supabase client.
- Every push to `main` and every pull request runs
  [.github/workflows/ci.yml](.github/workflows/ci.yml): the translation check, `ng build`, `npm run test:ci` and
  `npm run test:funciones`, on Node 24 (the version Vercel builds with).
- CI does not deploy, and a failing run does not stop a deploy: deploying is Vercel's job (see Hosting).

## Architecture

Angular 22 standalone SPA (no NgModules) backed by Supabase for auth and data. The browser talks to Supabase
directly via `@supabase/supabase-js`. The only server code is one Edge Function, `admin-usuarios` (see the Supabase
section), for the user administration that needs the `service_role` key.

**Angular 22 (upgraded from 18 on 2026-12-22, through 19, 20 and 21 with `ng update`).** What that left in the code:
- **Node.** Angular 22 needs Node `^22.22.3`, `^24.15.0` or `>=26`. Vercel builds with 24.x and so does CI.
- **Builders.** `angular.json` uses `@angular/build` (application, dev-server, karma). `@angular-devkit/build-angular`
  is gone, and [karma.conf.js](karma.conf.js) lists only the `jasmine` framework: the builder adds the rest.
- **Standalone is the default.** Components no longer write `standalone: true`. A new component doesn't either.
- **Change detection.** Angular 22 makes OnPush the default. The migration wrote
  `changeDetection: ChangeDetectionStrategy.Eager` (the new name of Default) on every existing component, so they
  behave as before. A new component should leave it out and get OnPush, which works because state lives in signals.
- **No `@angular/animations`.** Material animates with CSS since v20 and the app animates with `motion`, so
  `provideAnimationsAsync()` was removed and the package uninstalled. Tests need no `provideNoopAnimations()`.
- `ENVIRONMENT_INITIALIZER` is written `provideEnvironmentInitializer()`, and `effect()` needs no
  `allowSignalWrites` (it now warns).
- `provideHttpClient(withXhr())` keeps the XHR backend that Angular 18 used; the new default is `fetch`.
- `tsconfig.app.json` and `tsconfig.spec.json` suppress two template diagnostics, `nullishCoalescingNotNullable` and
  `optionalChainNotNullable`. The migration added that to keep the build as it was; turning them on would report
  the template `??` and `?.` that the types make unnecessary.

**Bootstrap chain:** [main.ts](src/main.ts) → [app.config.ts](src/app/app.config.ts) (`appConfig` providers: zone.js change detection with `eventCoalescing` — not zoneless, although Angular 22 defaults to zoneless —, router with `withComponentInputBinding()`, `provideHttpClient` (Transloco's loader needs it), `provideTransloco`) → [app.component.ts](src/app/app.component.ts) (just `<router-outlet />`).

There is no app shell: the top bar is [app-header.component.ts](src/app/core/layout/app-header.component.ts), which
**every screen imports and places itself** ("Carte vivante" first, then role-dependent links: Escáner, Admin).
- **It is the same on every page** (owner's decision, 2026-12-21): the landing, `/auth` and `/completar-perfil` use it
  too, so they have no brand or language switcher of their own. A new screen must add `AppHeaderComponent` to its
  `imports`.
- **It uses no Angular Material**, because the landing carries it and Material must stay out of the landing. Its
  buttons are the `.btn` primitive. The account menu (the avatar button, also shown on mobile) is a hand-rolled
  disclosure: a button with `aria-expanded` that shows a list of links. It closes on Escape (focus back on the button),
  on a click outside, and when focus leaves it. It leads to `/perfil`.
- While `AuthService` is still reading the session (`loading()`), the "Se connecter" link keeps its place but is
  invisible (`.espera`), so a signed-in user never sees it flash before their account menu.
- On a visitor with no session it shows the two public modes and a "Se connecter" link (`/auth?volver=<current url>`)
  instead of the account menu and "Publier"; the brand then leads to the landing instead of `/mapa`. On `/auth` that
  link keeps the `volver` it already had, and from the landing it carries none.
- Its links carry `ariaCurrentWhenActive="page"`. The listing's link is active on `/propiedades` with any query
  (`soloRuta`), because the listing writes its search and view there, and not on `/propiedades/nueva`. Until
  2026-12-23 it used `exact: true`, which compares the query too, so it went inactive as soon as a filter was set.
[avatar.component.ts](src/app/core/layout/avatar.component.ts) (`app-avatar`) draws a user's photo; the header,
`/perfil` and the admin's `user-dialog` all use it. The order is: their own photo (`avatar_path`), then their
Google photo (`provider_avatar_url`), then their initials. Its `src` input overrides all three with a preview
that is not saved yet (the admin dialog's chosen photo). It is decorative
(`aria-hidden`), so whoever places it shows the name next to it in text.

**Routing** ([app.routes.ts](src/app/app.routes.ts)) is fully lazy — every route uses `loadComponent`. The landing sits there alone; auth and every app screen hang off [material.routes.ts](src/app/material.routes.ts), lazily loaded with the Material providers (see the visual system). **Public routes** (`/mapa`, `/propiedades`, `/propiedad/:id`) attach `publicGuard`; protected routes (publishing, editing,
`/perfil`…) attach `authGuard`; role-restricted routes (`/escaner`, `/admin`) attach `roleGuard([...])`. **`/mapa` (the Carte vivante) is the post-login landing:** sign-in, profile completion, the
OAuth `redirectTo` and `roleGuard`'s fallback all go there, so Supabase Auth's redirect allowlist must include `/mapa`.
- **Publishing and editing** (`/propiedades/nueva`, `/propiedad/:id/editar`) also attach `perfilCompletoGuard`
  and `cambiosSinGuardarGuard` (see the auth flow and the form below).
- **The listing was at `/quebec-city` until 2026-12-23,** although it covers all of Quebec. The old paths
  (`/quebec-city`, `/quebec-city/nueva`) still lead to the new ones, with their query, so saved and shared searches
  keep working:
  - in production through a permanent 308 redirect in [vercel.json](vercel.json), which search engines follow;
  - in the app, and so under `ng serve`, through a relative `redirectTo` in `material.routes.ts`, which keeps the
    query.
- **Any other URL** shows a 404 page ([no-encontrada.component.ts](src/app/features/no-encontrada/no-encontrada.component.ts)).
  It is the `**` route, last in `material.routes.ts`. Vercel answers every path with `index.html` and a 200, so the
  page sets `<meta name="robots" content="noindex">` while it is shown.

**Coming back after sign-in (`?volver=`).** `authGuard`/`roleGuard` send a visitor to `/auth?volver=<the url they asked
for>`, and the contact and "Se connecter" links do the same. The auth screen then says why it is asking
(`auth.continue`) and returns there after a password sign-in or sign-up.
- `rutaVolver()` in [auth.service.ts](src/app/core/auth/auth.service.ts) accepts only an internal path: no `//host`, no
  absolute URL, not `/auth` itself. Anything else falls back to `/mapa`.
- Google always comes back to `/mapa` (the allowlisted URL). So `signInWithGoogle(volver)` keeps the path in
  `sessionStorage`, and `publicGuard` consumes it once the session exists (`tomarVolver()`).

**`core/` = cross-cutting singletons, `features/` = routed screens.**
- [core/supabase/supabase.service.ts](src/app/core/supabase/supabase.service.ts) — single `SupabaseClient` (PKCE flow, `detectSessionInUrl` for OAuth redirects). Everything else reaches Supabase through `inject(SupabaseService)`.
  - **supabase-js is loaded lazily** (since 2026-12-22), with an `import()` that starts at bootstrap, because
    `LanguageService` creates the service there. The landing paints without waiting for it.
  - `listo()` resolves with the client. `client` returns it once loaded and **throws before that**.
  - `AuthService.init()` awaits `listo()`, and every guard awaits `whenReady()`, so a screen behind a guard always
    finds the client loaded. Its services may read `.client` in a field initializer.
  - Code that can run before that awaits `listo()` or reads `.client` only when it needs it: `AuthService`'s
    sign-in methods (`/auth` has no guard), `LanguageService.persistToProfile()` and `app-avatar`.
  - Nothing in the initial bundle may import a *value* from `@supabase/supabase-js`, only types
    (`import type`). One value import would pull the whole library back in; check the build's initial total.
- [core/auth/auth.service.ts](src/app/core/auth/auth.service.ts) — reactive auth state via **signals** (`session`, `profile`, `loading`) and `computed` (`isAuthenticated`, `role`, `needsProfileCompletion`). Subscribes to `onAuthStateChange` to stay in sync. Exposes `whenReady()` — a promise guards await before deciding, so async guards never race the initial session fetch.
- [core/guards/](src/app/core/guards/) — `authGuard` (requires session → `/auth?volver=`), `roleGuard(allowed[])` factory (session + role check → `/mapa`), `publicGuard` (no session needed) and `perfilCompletoGuard` (phone required → `/completar-perfil`). All four `await auth.whenReady()` first.
  `cambiosSinGuardarGuard` is a `CanDeactivate` for any screen that implements `ConCambiosSinGuardar`: it asks with
  the browser's own `confirm()` (`common.unsavedChanges`), which is accessible and needs no Material.
  `publicGuard` waits so that a public screen never paints the visitor view and then swaps it, and so that
  `PropertyService` already knows which columns to ask for. On the initial navigation it also sends a deactivated
  account to `/auth` (it used to be `authGuard`'s job on `/mapa`) and applies the Google `volver`.
- [core/models/database.types.ts](src/app/core/models/database.types.ts) — hand-written interfaces mirroring the Supabase schema (`Profile`, `Property`, `PropertyMedia`, `PropertyDimension`, `ScanRequest`) and union string types (`UserRole`, `PropertyType`, `PropertyStatus`, etc.). Keep these in sync with the DB manually.
- [core/util/](src/app/core/util/) — `format.ts` (`formatCAD()`, `formatNumber()`, `formatDate()`, `formatDateTime()`, `formatDateParts()`, `buildAddress()`), `geocoding.service.ts` (Nominatim), `recorridos.ts` (`urlRecorrido()`, the 3D tour allowlist) and `safe-url.pipe.ts` (the iframe gate that applies it), `motion.ts` (lazy `motion`, see below), `maplibre-css.ts` (on-demand MapLibre stylesheet, see below), `local-date-adapter.ts` (imported only by `material.routes.ts`, see the visual system), `errors.ts`,
  `fotos-perfil.service.ts` (profile photo in Storage, shared by `/perfil` and the admin dialog; see Storage),
  `imagenes.ts` (re-encoding before upload, see Storage).
- **Supabase errors (`PostgrestError`, `StorageError`) are plain objects, not `Error` instances** — an `instanceof Error` check drops them silently. Services `throw error` as-is; components' `catch` blocks read the text with `errorMessage(e, fallback)` from [errors.ts](src/app/core/util/errors.ts) and put it in `errorText`.

**Features:** `landing/`, `auth/`, `live-map/` (the Carte vivante at `/mapa`, see below), `properties/` (`listado` list+map+split, `property-form`, `property-detail` with the Three.js floor model; `shared/property-media.ts` holds the photo/tour/measured-room helpers both lists use), `scanning/` (scanner panel), `admin/` (scanner assignment, `schedule-dialog`, user management: `user-dialog` + `usuarios.service.ts`, the audit
log: `registro.component.ts` + `registro.service.ts`),
`profile/` (`/perfil`, each user's own profile: `profile.component.ts` + `perfil.service.ts`, see below).

**Map and geocoding are deliberately key-free**, and each choice carries a constraint:
- Two maps use **maplibre-gl**: the listing's [property-map.component.ts](src/app/features/properties/listado/property-map.component.ts) and the Carte vivante's [live-map.component.ts](src/app/features/live-map/live-map.component.ts).
  Both use the free OpenFreeMap `liberty` style.
  - Pins are `<button>`s with an `aria-label` (price · address). Their visuals sit on inner children,
    because MapLibre positions the marker element itself with `transform`; scaling it would break that.
  - They are the imperative corners of the app. Markers are held in a `Map` and re-rendered by
    `effect()`s watching the `properties`/`selectedId` inputs, so each map must tear itself down in
    `ngOnDestroy`.
  - Both set `ViewEncapsulation.None` in order to style MapLibre's own DOM.
- **`maplibre-gl.css` (70 kB) is loaded only where a map is shown.** `angular.json` emits it as a non-injected style bundle (`"bundleName": "maplibre", "inject": false`, build target only), served unhashed at `/maplibre.css`. `cargarHojaMaplibre()` in [maplibre-css.ts](src/app/core/util/maplibre-css.ts) inserts a `<link>` for it once and resolves when it has loaded; both map components await it before creating the map. It places the link *ahead* of every other stylesheet so the components' own overrides keep winning. A new map must await it too.
- [geocoding.service.ts](src/app/core/util/geocoding.service.ts) uses **Nominatim**, which permits at most 1 request/second. That is why the property form only geocodes on an explicit "buscar coordenadas" button press, never on keystroke. Preserve that, or swap the provider.
- Properties with null `latitude`/`longitude` simply have no pin; `DEFAULT_MAP_CENTER` (Montréal) is the fallback center.

**Auth flow specifics:** email/password sign-up passes `first_name`/`last_name`/`phone` as user metadata. A `profiles` table row is expected to exist per auth user (created by a DB trigger, loaded by `loadProfile`).
- **Google users have no phone,** so `needsProfileCompletion` sends them to
  [complete-profile.component.ts](src/app/features/auth/complete-profile.component.ts) at two moments:
  - **On Google's return.** `signInWithGoogle()` always stores a `volver` (`/mapa` when there is none), so
    `publicGuard` recognises the return. Without a phone it goes to `/completar-perfil?volver=…`. The user may
    postpone it ("Plus tard" goes on to `volver`), because browsing and contacting don't need it.
  - **Before publishing or editing.** `perfilCompletoGuard` sends them to
    `/completar-perfil?volver=…&motivo=publicar`, which explains why (`leadPublish`). There, "Plus tard" goes to
    `/mapa`, since `volver` would lead straight back.
  - After saving it continues to `volver`. `completeProfilePhone()` throws a failed save, and the screen shows it
    in its persistent `role=alert`. It used to carry on as if it had saved.
- **Auth errors are recognised by `error.code`,** never by the English message (`ERRORES_AUTH` in
  [auth.component.ts](src/app/features/auth/auth.component.ts), `ERRORES_PASSWORD` in `/perfil`). A network failure
  (`AuthRetryableFetchError`, no code) shows `common.checkConnection`. Anything else is shown as Supabase wrote it.
A **deactivated** account is turned away with `auth.errors.deactivated`, whichever way it arrives:
- Password sign-in fails with the Auth error code `user_banned` ([auth.component.ts](src/app/features/auth/auth.component.ts)).
- Google sends it back with `error_code=user_banned` in the URL, which `AuthService` reads on start.
- A session that still exists (token alive, or ban missing) is caught by `loadProfile()`: when `profile.active`
  is false it signs out with `scope: 'local'` and sets the `cuentaDesactivada` signal, which the auth screen shows.
  `loadProfile()` runs on sign-in, on every auth event, and again when the tab becomes visible (at most once a minute).
- On a public route, `publicGuard` sends it to `/auth` on the initial navigation (Google's return, or a page load
  that `loadProfile()` just expelled). After that, `expulsar()` navigates there itself.

## Business rules (do not break)

- **The expediente (`EXP-YYYYMM-DD-NNNN`) is generated by a DB trigger.** Never send it from Angular.
  The database enforces it: one sent with an INSERT is discarded and generated, and an UPDATE that changes it is
  refused (trigger `properties_proteger_columnas`, migration `proteger_columnas_propiedad_y_visita`).
- **Real security lives in RLS, not in the guards.** Guards are UX only. Every operation must be safe
  even if someone calls the Supabase API directly. The `role` column on `profiles` is protected by a
  trigger: only an admin can change it.
- **Who owns and who scans a property are set by an admin only** (same trigger, since 2026-12-22). Only an admin
  changes `owner_id` or `scanned_by`, on INSERT too, because `scanned_by` is what gives a scanner rights over a
  property. An owner who set it to themselves could have written their own tour and rooms.
- **Scan requests** (trigger `scan_requests_proteger_columnas` and policy `scan_insert`, same migration):
  - Anyone but an admin requests a visit only for a property they can edit, with no scanner, no date and status
    `solicitado`.
  - The assigned scanner may change the status, but not the property, the requester or the scanner.
  - Before, a client could set any `scanner_id`, and the policy that lets a requester read their scanner's profile
    then let them read that person's whole profile, phone and email included. Any listing's `owner_id` was enough.
- **Who reads a profile** (`profiles_select`, migration `perfiles_sin_lectura_de_escaner`, 2026-12-23): its owner,
  an admin, and whoever requested a visit, for the scanner assigned to it.
  - Until 2026-12-23 every scanner could read every profile, emails and phones included. No screen needed it: the
    scanner panel shows the listing's contact (`properties.contact_*`), not anyone's profile.
  - A screen that needs someone else's name must get it another way (a column of the row it already reads, or an
    RPC that returns only that), not by widening this policy.
- **3D walkthrough URLs are allowlisted** (Matterport, Kuula, Polycam), in one place:
  `urlRecorrido()` in [recorridos.ts](src/app/core/util/recorridos.ts).
  - It accepts only `https:`, with no user or password, on a listed host or a subdomain of one.
  - It is applied when saving (the scanner's field validator and `ScanService.saveTours()`, before its RPC) and
    again when rendering: [safe-url.pipe.ts](src/app/core/util/safe-url.pipe.ts) gates the iframe, and `tourEmbed()`
    ignores any other URL, so it gets no 3D badge and no "Ouvrir la visite" link.
  - **Requiring `https:` is what stops an XSS.** The pipe marks the URL as trusted for an iframe, and an iframe
    whose `src` is `javascript://matterport.com/%0a…` runs its code with the page's origin, which can read the
    session in `localStorage` (checked in Chrome on 2026-12-22). Until 2026-12-22 the pipe checked only the host.
  - **The database applies it too** (migration `recorridos_y_medidas_del_escaner`, 2026-12-22). The
    `property_media_recorrido_permitido` CHECK refuses a `tour_3d` row unless its `embed_url` is `https://` on one of
    those hosts or a subdomain, with no user, password or whitespace.
    - Its regex is stricter than the browser's `URL`, never looser. A new host goes into both.
    - The render-time check stays, as a second line.
  - Only the assigned scanner or an admin writes `tour_3d` rows: the `media_write_*` policies add
    `private.can_measure_property()` for them. The owner still manages the photos.
  - Angular blocks external iframe `[src]` by design — do not blanket-bypass it. A template binds the pipe's
    result only inside `@if (url | safeTourUrl; as src)`, never binds `null` to `[src]`.
- Roles: **Cliente** (default on sign-up) → **Escáner** → **Administrador**.
- **Browsing is public; acting needs a session** (requirement of 2026-12-07):
  - The Carte vivante, the listing and a property's page are seen without signing in: the `disponible` listings,
    with their photos, tour and measured rooms.
  - Publishing, editing and deleting a property need a session. The `anon` role has no write privileges and no
    write policy (migration `lectura_publica_anon`).
  - **Renting means contacting the owner, so it needs a session.** The database never gives the four `contact_*`
    columns to `anon`. Without a session, the contact card, the map sheet and the mobile call bar ("Louer") lead to
    `/auth?volver=/propiedad/<id>`.
- **Deleting a listing means withdrawing it, never deleting the row** (owner's decision, 2026-12-07), as users are
  deactivated rather than deleted.
  - Withdrawing sets `status = 'inactiva'`, shown as "Retirée" / "Withdrawn" / "Retirada". The listing leaves the
    searches, the map and the visitors' view, but its owner, the admins and its assigned scanner still see it.
  - The detail page has "Retirer l'annonce" next to "Modifier" (`canEdit()`). It asks for an inline confirmation
    that takes focus. While withdrawn, a notice offers "Remettre en ligne" (back to `disponible`). Both answer with
    a snackbar; on success the focus moves to whatever replaced the pressed button.
  - `PropertyService.cambiarEstado()` writes through `properties_update` and returns `false` when no row changed:
    an UPDATE that RLS refuses gives no error, only zero rows.
  - **No hard DELETE through the API**, not even for an admin (migration `sin_borrado_de_anuncios`):
    `properties_delete` is `using (false)`, the only DELETE policy on `properties`.
    - It was disabled rather than dropped, because the Supabase MCP server asks for a confirmation on a
      `DROP POLICY` that the session could not show. The effect is the same.
    - Don't "restore" it. Cleaning up a row is done in SQL as the table owner.
- **Every user edits their own profile at `/perfil`**, directly through Supabase with their own session:
  - first name, last name and phone (required, because an empty phone sends them back to `/completar-perfil`);
  - the photo (avatar);
  - the interface language, through the same `LanguageService` as the header switcher;
  - their password.
  The sign-in email is not editable there: it lives in Auth, and only the `admin-usuarios` Edge Function changes
  it. `protect_role_change` still refuses role, `active` and email changes from the API.
- **An admin can also see and change any user's photo**, from `user-dialog` when creating or editing them.
- **Users are deactivated, never deleted.** "Deleting" a user means deactivating it, which has two layers that
  move together, both written by the `admin-usuarios` Edge Function:
  - an Auth ban (`ban_duration`), which blocks sign-in and token refresh;
  - `profiles.active = false`, which **restrictive** RLS policies (`*_solo_activos`, `profiles_activos_*`) AND
    onto every table and `storage.objects`, so a still-valid token reads nothing. `private.is_active()` backs them.
  - An inactive user can still read their own `profiles` row: that is how the app learns why it was refused.
  - Deactivation writes the profile first and then the ban; reactivation lifts the ban first. Either way a
    half-done call leaves the user locked out, not let in.
  - The `protect_role_change` trigger guards `active` like `role`: only an admin may change it, never on their
    own row. It also refuses any change to `profiles.email` from the API, because the sign-in email lives in
    Auth and only the Edge Function updates both. Likewise it refuses any change to `provider_avatar_url`: only
    the Google sign-in trigger writes that column.
  - An admin can't change their own role or deactivate themselves (UI, Edge Function and trigger all refuse).
- **Every admin action is recorded** in `auditoria_admin` (since 2026-12-23, see the Supabase section): who did it,
  what, and to which user or listing. It holds the names of the fields changed, never a password or a personal
  value. Only active admins read it, and nobody can change or delete it through the API.
- Room dimensions come from the 3D scan and are entered by the Escáner; the total area is written back
  to `properties.area`. It is **derived, never typed in**, and the database enforces it (migrations
  `superficie_derivada_de_medidas` and `superficie_avisa_siempre`, 2026-12-22):
  - After each statement on `property_dimensions`, a trigger sets `area` to the sum of the rooms, rounded to
    2 decimals, in `m2`. With no rooms, or a sum of 0, `area` stays as it was.
  - That trigger always updates the property, even when the sum is unchanged. The UPDATE is the Realtime event
    that tells the Carte vivante the rooms changed.
  - While a property has rooms, an UPDATE of `area` or `area_unit` from anywhere is turned back into the sum
    (`properties_superficie_medida`). There is no error: the write simply doesn't stick.
  - Only the assigned scanner or an admin writes rooms (`private.can_measure_property()`), not the owner.
  - The edit form still locks its area field once a property has measured rooms (`areaMedida`, hint
    `property.form.fields.areaMeasured`) and leaves `area` and `area_unit` out of the update.
- `saveDimensions()` and `saveTours()` **replace** the stored set rather than merging into it, so callers must
  always submit the complete set.
  - Each is one RPC (`guardar_medidas`, `guardar_recorridos`, migration `guardados_atomicos`), so each save is a
    single transaction: if anything fails, the old set is still there. Until 2026-12-22 they were a DELETE and an
    INSERT sent separately.
  - The RPCs are `SECURITY INVOKER`, so RLS still decides. They check `can_measure_property()` first only to give
    a clear error instead of zero rows.
  - `guardar_medidas` skips rooms without a name. `guardar_recorridos` trims the URLs, skips empty ones and keeps
    their order in `sort_order`.
- Assigning a scanner writes `properties.scanned_by` as well as `scan_requests.scanner_id` — that column
  is what grants the scanner edit rights through RLS, so the two must move together.
  - The RPC `asignar_escaner` (`ScanService.assignScanner()`) writes both in one transaction.
  - It is for admins only, and accepts only an active `escaner` or `administrador`. Null unassigns and sets the
    visit back to `solicitado`.
  - It also grants read rights, whatever the status (`properties_select` and `can_view_property()`, migration
    `lectura_escaner_asignado`): whoever can edit a property can read it.
  - Without that, a withdrawn listing reached the scanner's panel as a visit with `properties: null`, and broke
    it. `saveDimensions()` duplicated rooms too: its DELETE only reaches rows the user can see.
- Because RLS is the authorization layer, the services intentionally issue **unscoped** queries
  (`listRequests()` selects all of `scan_requests`; `buscar()` narrows `properties` only by what the user
  chose — the "only mine" toggle, type, price, text — and otherwise by `status = 'disponible'`) and let the
  database narrow the rows. Don't "fix" that by adding client-side owner filtering; it would be redundant and would
  mask a missing policy.

## Visual system — "Lin & Bronze"

Brief: `requerimiento/2026-11-28-GUI-UX.txt`. The palette, typography and type sizes are copied from the
owner's reference project `/home/harold/proyectos/agencia-inmobiliaria`, by the owner's explicit choice: linen
and cream neutrals, oak/walnut/bronze accents, Cormorant Garamond headings. That choice overrides the old
"no cream + high-contrast serif" rule. Tokens live in [src/styles.scss](src/styles.scss), whose opening
comment explains the intent; read it before changing tokens. **Always use the tokens; never invent
colours, fonts or spacing.**

**Do not use the `ui-ux-pro-max` or `hallmark` skills in this project.** Both were uninstalled from it on
2026-11-28 at the owner's request. A `ui-ux-pro-max` plugin is still installed at user level, so its skills
may still be offered; don't invoke them here. The project's own skills live in `.claude/skills/`:
`angular-material-ui`, `emil-design-eng`, `animate`, `animation-performance`, `choreograph`,
`review-animations`, `mobile-native`, `threejs`.

**Two layers, two toolkits:**
- **Landing (public):** its own CSS on the tokens, with CSS grid and no Material. The `.btn` primitive
  (`--pri`/`--bronze`/`--ghost`/`--lg`) exists only for the landing and for the shared top bar, which the landing
  also shows.
- **Login and app (Cliente, Escáner, Administrador):** Angular Material 22. The M3 theme is in
  [src/theme/_m3-theme.scss](src/theme/_m3-theme.scss), re-dressed with the tokens through `--mat-*` custom
  properties in `:root`.
  - Restyle Material through those tokens, not through selectors. Material's CSS is injected lazily after
    `styles.scss`, so a global rule of equal specificity loses. That is why table headers are styled via
    `--mat-table-header-*`.
  - **Material 20 renamed every `--mdc-*` token to `--mat-*`, not always by prefix alone.** The snackbar's are
    `--mat-snack-bar-*`, and the migration wrote `--mat-snackbar-*`, which nothing reads. A token Material doesn't
    read fails silently, so check a new one against the built CSS (`grep -o 'var(--mat-[a-z-]*' dist/…/browser/*.css`).
  - `styles.scss` puts the Material includes in one `:root` block and the app's tokens in another, because Sass
    warns about declarations mixed with nested rules (`mixed-decls`). `mat.core()` is now
    `mat.elevation-classes()` plus `mat.app-background()`, outside `:root`.
  - Only the Material components in use are themed: there is one `mat.*-theme` include per component in
    `styles.scss`. A newly used component needs its include added there, or it renders without colours.

**Material stays out of the initial bundle.** Every Material route hangs off the lazy
[material.routes.ts](src/app/material.routes.ts), together with its providers: the date adapter, the
form-field defaults (`appearance: 'outline'`), the snackbar options and the effect that keeps the
datepicker locale in sync with the language.
- Importing a single Material token from `app.config.ts` or `app.routes.ts` drags about 95 kB into the
  initial bundle.
- Root-provided Material services (`MatSnackBar`, `MatDialog` and the CDK `Dialog`) are **re-provided in
  that route**. Otherwise they are built from the root injector, and whatever they open cannot see the
  route's providers. Passing `injector` or `viewContainerRef` to `dialog.open()` does not fix it: a dialog
  with a datepicker then fails with "No provider found for DateAdapter".
- [local-date-adapter.ts](src/app/core/util/local-date-adapter.ts) controls how date fields are typed.
  - They are always typed `YYYY-MM-DD`, the Canadian standard. `es-CA` would otherwise show
    `30/11/2026`.
  - The adapter parses that format as a local date. `NativeDateAdapter` reads it as UTC midnight, which
    lands a day early in Montréal.

**Colour roles — non-overlapping. Do not blur them:**
- `--espresso` = **action**: the primary button (`mat-flat-button`).
- `--bronze` = **brand and active state**: tab indicator, focus ring, active nav link, italic words in titles.
- `--slate` = **verified/measured**. It is reserved **solely** for the differentiator, via `.trust`: the 3D
  tour badge, the floor model, the measured rooms and the derived total area. If slate appears on ordinary
  UI it stops meaning anything, and the one thing that separates Rentaree from Centris disappears.
- **Status colour follows meaning:** sage = done/ok, ochre = pending, terra = error/cancelled. A status
  chip never uses espresso. `scanStatusChip()` in
  [scan-status.ts](src/app/features/scanning/scan-status.ts) maps scan statuses; the scanner panel, the admin and the
  detail page's visit all use it.
- **Prices** are `--bronze-d`: plain `--bronze` gives about 4.4:1 at the 18–25 px they use, under the 4.5:1 that
  text of that size needs.
- **Neutrals:**
  - `--bg` and `--card` for surfaces, `--linen` for fills.
  - `--line`/`--line2` for dividers. `--line-strong` is the only valid control border (≥3:1, WCAG 1.4.11).
  - `--ink`/`--ink2`/`--ink3` for text. `--ink3` reaches 4.5:1 on every neutral surface, `--linen2` included.
  - `--scrim` for overlays on photos. Never hard-code `#fff`/`rgba(255,255,255,…)`.
- **Light only** (`color-scheme: light`): the reference has no dark mode, so the old one was not carried over.

**Type and size:**
- Cormorant Garamond (`--serif`) is for headings, prices and KPI figures; Manrope (`--font`) is for the UI.
- **The fonts are served by the site itself, not by Google Fonts** (since 2026-12-22), so the visitor's IP never
  reaches Google (Quebec's Law 25) and no extra connections are opened before the first paint.
  - They are the variable versions from Fontsource (`@fontsource-variable/cormorant-garamond`, with its italic, and
    `@fontsource-variable/manrope`), `@use`d without extension at the top of `styles.scss`. The build copies the
    woff2 files to `/media/`, and the browser downloads only the subsets a page uses (about 100 kB in latin).
  - Their family names end in " Variable", so the tokens name those first. The Material theme takes the tokens too
    (`brand-family: var(--serif)`, `plain-family: var(--font)` in `_m3-theme.scss`): a bare `'Manrope'` there would
    match no loaded font and fall back to the system font.
- Sizes are mobile-first in `--fs-*`. Under `(min-width: 960px) and (pointer: fine)` they switch to the
  reference's exact desktop scale (13.5px base). On touch, body text is 15px and inputs 16px, because iOS
  zooms the page below 16px.
- Figures use `.tnum`. There is no monospace font any more.

**Mobile first:**
- **Bottom tab bar.** Below 760px the app nav is a fixed bottom tab bar
  ([app-header.component.ts](src/app/core/layout/app-header.component.ts)).
  - A screen with its own bottom bar marks it `.own-bar` (the call bar on the detail page, the save bar on
    the form). `body:has(.own-bar)` hides the tab bar.
  - Any other sticky bottom bar sits above the tab bar, at `bottom: calc(66px + env(safe-area-inset-bottom))`.
  - Snackbars are lifted above it globally.
- **Touch, hover and press.** Every interactive element clears 44px (`--touch`); compact controls keep the
  tap area with `.tap-44`. Hover styles live only under `(hover: hover) and (pointer: fine)`. Press
  feedback is `:active { transform: scale(.97) }`, applied globally to Material buttons.
- **`.tools-dense`** gives toolbars Material's compact density (40px), on desktop with a mouse only. Touch
  keeps 48px fields.
- **Filters on mobile** open in a `mat-bottom-sheet` with `panelClass: 'sheet'`. The panelClass lands on
  the overlay pane, so the CSS is `.sheet .mat-bottom-sheet-container`.
- **Stacked tables.** `.t-stack` on a `<table mat-table>` turns each row into a card below 760px.
  - Each cell carries its visible label in `<span class="cell-lb" aria-hidden="true">`. Cells keep the
    `role=row`/`cell` that mat-table sets, and the header stays available to screen readers.
  - The rule is global because mat-table creates `thead`/`tbody` without the encapsulation attribute.

**Shared primitives — reuse, never redefine locally:**
- Layout and structure: `.wrap`, `.pg-h` (page header: `.eyebrow` + serif `h1`), `.eyebrow`, `.card`
  (+ `__h`/`__b`), `.kpis`/`.kpi` (+ `--hero`, `__lb`, `__v`, `__s`), `.scroller`, `.t-stack`/`.cell-lb`.
- Labels and messages:
  - `.chip` is a *non-interactive* status label with a dot (`--ok`/`--warn`/`--bad`/`--dark`/`--nodot`).
    Clickable filters use `mat-chip-option`, never `.chip`.
  - `.trust` is the verified/measured badge.
  - `.msg` (+ `--error`/`--ok`) carries no margin; spacing belongs to whoever places it.
- Floating panels over a map: `.glass` (translucent cream + blur + `--shadow-float`; solid under
  `prefers-reduced-transparency`). Keyboard hints: `.kbd`, hidden on `(pointer: coarse)`.
- Utilities: `.sr-only`, `.skip`, `.tap-44`, `.tnum`.
- Icons are inline SVG only, as `svg.i` (1.5 stroke, `currentColor`, `aria-hidden`): no emoji, no icon font.
- A component's inline `styles` carry layout, density and one-off decoration only.

**Feedback must be announced.**
- **Live regions pre-exist.** A `role=status`/`role=alert` element created in the same change-detection
  pass as its text is usually not announced. The container always exists, and only its content sits inside
  the `@if`. `.msg:empty { display: none }` relies on Angular stripping whitespace-only text nodes.
- **Long saves** (the form, the scanner's two save buttons) show errors inline in that persistent
  `role=alert`.
- **Writes with no confirm button** (the admin's assign-scanner and change-role) must acknowledge
  success with a `MatSnackBar`, which announces through its own live region.
- **When an instant save fails:**
  - A snackbar opens with `panelClass: 'snack--error'` and `politeness: 'assertive'`.
  - The control is set back to the stored value (`ev.source.value = …`), because the select already shows
    the rejected choice.
- **Errors are identified in text, never by colour alone** (WCAG 1.4.1 / 3.3.1). Use `mat-error`; Material
  wires `aria-describedby` and `aria-invalid`. A form's `errorFor(ctrl)` returns a *key*.
- **A failed load is not an empty result.** The listing, the detail page and the scanner panel each keep a
  `loadError` signal. On failure they say so (`common.checkConnection`) and offer a "Réessayer" button
  (`common.retry`), instead of showing "0 résultats", "introuvable" or "aucune visite".
  - **Listing.** The `role=status` results line says it, and the panel stays until a search succeeds, so the
    button never disappears from under the focus.
  - **Detail page and scanner.** The error heading (`tabindex="-1"`) takes focus, so it is announced and Tab
    reaches the button. A scanner reload that fails after a save keeps the list already shown.
  - **Not found is not an error.** `PropertyService.getById()` returns null for an id that is not a uuid
    (Postgres `22P02`).
  - supabase-js retries a failed GET a few times, so the error appears after about 7 seconds.

**Repeated controls need individual accessible names.** Six identical selects in a table all announce as
"combo box". Each carries `[aria-label]` naming its row, for example `admin.users.roleFor` → "Role of Marie
Tremblay". A container that scrolls horizontally needs `tabindex="0" role="region"`, or it is unreachable
without a mouse (WCAG 2.1.1).

**Tabs and disclosures:**
- **Tabs are always `mat-tab-group`,** which implements the full WAI-ARIA tabs pattern. Set
  `animationDuration="0ms"`: tabs switch too often to slide.
- **The scanner's visit list keeps a hand-rolled disclosure:** `<h2><button aria-expanded aria-controls>`.
  `mat-expansion-panel` cannot sit inside a heading, and heading navigation is how the visits are browsed.
  The `aria-controls` target always exists; only its content is conditional.

**Motion (Emil Kowalski's rules, via the project skills):**
- Animate only `opacity` and `transform`. Use the tokens `--ease-out`/`--ease-in-out`/`--dur-*`.
- Nothing animates that is used tens of times a day.
- Entrances go through [core/util/motion.ts](src/app/core/util/motion.ts), never `import 'motion'` directly.
  - `cargarAnimate()` checks `prefers-reduced-motion` *before* the dynamic `import()`, so a user who asks
    for reduced motion never downloads the library.
  - Use `aparecer(elements, { escalonado, desplazamiento })`.
  - Stagger is capped: the property list animates only its first 10 cards.
- `styles.scss` ends with a mandatory `prefers-reduced-motion` block.

**3D floor model** ([floor-model.component.ts](src/app/features/properties/property-detail/floor-model.component.ts)).
Three.js r171 draws each room from its measured width × length. **The layout is approximate.**
`layoutRooms()` packs the rooms into rows, because the DB stores dimensions, not positions, and the UI says
so in a note. The Matterport tour stays a separate tab.
- **Loading.** `three` and `OrbitControls` are `import()`ed lazily, with only type imports at the top of
  the file.
- **Rendering.** It renders on demand, outside `NgZone`, with `devicePixelRatio ≤ 2`. Room labels are
  `CanvasTexture`s painted on the floor.
- **Touch.** A "tap to explore" overlay stops the canvas from swallowing page scroll on phones.
- **Fullscreen** uses the Fullscreen API where it exists. On iPhone it falls back to CSS (`html.fm-open`),
  which also neutralises the `z-index` stacking context of the active `mat-tab` body.
- **Teardown.** `ngOnDestroy` disposes every geometry, material and texture.

**Carte vivante** ([features/live-map/](src/app/features/live-map/), route `/mapa`, the post-login landing, public).
A visitor without a session sees the available listings; the sheet's contact asks them to sign in.
Its layout follows the owner's reference (`agencia-inmobiliaria`, `#map`): a full-bleed map with floating `.glass`
panels. The reference's village is a fictional Three.js scene; here it is the real city in MapLibre, with the
liberty style's 3D buildings from zoom 14.
- **Pieces.** [live-map-page.component.ts](src/app/features/live-map/live-map-page.component.ts) owns the data and
  the layout. Its children are:
  - `app-live-map`: the map, pins, camera and light;
  - `app-lm-rail`: the property list, styled like the reference's "Biens de l'agence"; a swipe strip on mobile;
  - `app-lm-clock`;
  - `app-lm-today`: today's scans, new listings, the next visit, and a role-specific call to action;
  - `app-lm-sheet`: the selected property; a bottom sheet on mobile;
  - `app-lm-timeline`: the day line.
- **Live clock.** `RelojMapa` ([reloj.ts](src/app/features/live-map/reloj.ts)) is provided by the page, not
  root, so every visit starts live.
  - It follows Montréal time (`America/Toronto`), never the browser's zone. Anything shown next to it (today's
    visits, the next visit) is formatted in that zone too.
  - It can be paused, sped up (×60/×300), or scrubbed on the timeline, which is a `role=slider`.
  - `solMontreal()` approximates sunrise and sunset (NOAA). The phase (day, golden hour, night) drives
    `map.setLight()` and a multiply tint over the canvas. A light mode forced by hand uses a representative sun
    position, not the real one.
- **Camera and padding.** The floating panels are expressed as map padding: the page computes `relleno()` for
  the current layout.
  - `volarA()`/`verTodo()` receive the *final* padding and pass it to `flyTo`, because a separate `easeTo` for
    the padding would cancel the flight.
  - The padding effect waits for `moveend` before easing.
- **Guided tour** (T): an intro, one stop per property (fly in, slow orbit), and an outro. Its caption has a
  progress bar and a `role=status` line. It pauses with the clock button and stops with Esc.
- **Keyboard shortcuts** are bound on `<main>` only, so they never fire while focus is elsewhere (WCAG 2.1.4):
  - 1–9 pick a property; O = overview; Z/X zoom; Q/E rotate; T = tour; N = light; Esc closes;
  - each city gets a free first-letter key.
- Data is `disponibles()` + `listRequests()`, narrowed by RLS like everywhere else. Without a session,
  `listRequests()` is skipped.
  - `disponibles()` is a plain PostgREST query, not `buscar_propiedades`, because the sheet shows the contact to a
    signed-in user and the RPC never returns it.
  - It loads every available listing at once, with its media. That is fine at today's size; with many listings the
    map would need to ask for the visible area only, or cluster.
- **Live updates (Supabase Realtime).** The page subscribes to Postgres Changes on `properties`,
  `property_media` and `scan_requests`.
  - **An event is a signal, never data.** It schedules one debounced reload (600 ms) through the normal API,
    so what is drawn still passes through RLS. If the open property was touched, its sheet is refetched too.
    Realtime itself only delivers rows the user can read.
  - **Each visit uses a unique channel name.** supabase-js returns an existing channel with the same name,
    and the previous visit's channel may still be closing, so `.on()` would throw.
  - **Fallbacks.** After a reconnect it reloads once. It also reloads when the tab becomes visible after
    60 s, because a hidden tab can lose the socket.

## i18n (trilingual: FR default, EN, ES)

Transloco (`@jsverse/transloco`), configured in [app.config.ts](src/app/app.config.ts). **French is the
default and the fallback** — in Quebec that is a legal matter, not a preference. Translations live in
`src/assets/i18n/{fr,en,es}.json` (registered as an assets folder in `angular.json`; the project also
serves `public/`).

- **Never hard-code a user-visible string.** Templates wrap in `*transloco="let t"` and call `t('key')`.
  Where `t` collides with a loop variable, the alias is `tr`.
- **Store keys in signals, never translated text.** A translated string put in a signal freezes in the
  language it was built in and won't follow a language change. The convention is `errorKey` (a key) plus
  `errorText` (a raw Supabase message with no key of its own, shown as-is). Same for
  `geoMsg` / rejected photos: `{ key, params }`.
- Labels that live in TypeScript are keys too: `PROPERTY_TYPES`/`CA_PROVINCES` carry `labelKey`
  ([constants.ts](src/app/core/config/constants.ts)), plus the `propertyTypeKey()` and `scanStatusKey()`
  helpers. `computed()` in a component returns the **key**; the template translates it.
- **Page titles** (WCAG 2.4.2) work the same way: each route's `title` is a key, and
  [titulo-traducido.strategy.ts](src/app/core/i18n/titulo-traducido.strategy.ts) translates it as
  "Page · Rentaree" and re-translates it on a language change. A new route needs a `title`.
- Language resolution order ([language.service.ts](src/app/core/i18n/language.service.ts)): `localStorage`
  → browser language if `en`/`es` → `fr`. The profile's `profiles.language` is applied later, on login, by
  `AuthService.loadProfile()` — the profile isn't known before then. `LanguageService` must not inject
  `AuthService` (circular); it reads the user from the Supabase session to persist.
- **`LanguageService` is created at bootstrap**, by an `ENVIRONMENT_INITIALIZER` in `app.config.ts`. Keep it
  there. Its constructor sets Transloco's active language. If the service were first created inside a
  `*transloco` view (the landing's language switcher), that change would make Transloco re-render the view
  while it was still being created. That broke the landing in French: in development it did not render, and in
  production the switcher received a half-built service.
- **Money and dates follow the active language.** `activeLocale` in [format.ts](src/app/core/util/format.ts)
  is a *signal* on purpose: `computed()`s calling `formatCAD()`/`formatDate()` recompute on a language
  change, so card prices and map pins re-format without a reload. Currency is always CAD; the locale
  (`fr-CA`/`en-CA`/`es-CA`) is what changes.
- Missing keys fall back to French rather than rendering the raw key (`useFallbackTranslation`), so a
  missing translation is easy to miss — after adding keys, add them to **all three** files.

**Adding a key:** pick a semantic path (`property.form.postalCode`, never a number or the Spanish text),
add it to `fr.json`, `en.json` and `es.json`, and use `t('…')` in the template. Then run
`node scripts/verificar-i18n.mjs` (CI runs it too).
- It checks that the three files have identical key sets.
- It checks that every key written as a literal in `src/app` resolves to a text in all three. A literal counts as a
  key when it has dots and its first segment is a section of `fr.json`, so `errorKey.set(…)`, `labelKey` and route
  titles are covered too.
- Some keys are built at runtime from enum values (`t('roles.' + role)`, `scan.status.*`, `property.status.*`,
  `property.types.*`, `common.languages.*`, `landing.quotes.<q>.*`). The script can't see those, so adding an enum
  value means adding its subkey by hand in all three files.

## Quebec market

- Prices in **CAD**, Canadian formatting (`1 650 $`) — use `formatCAD()` from `core/util/format.ts`.
- Reference cities: **Montréal**, **Laval**. Default city `Montréal`, default province `QC`.
- Canadian postal codes (`H2J 2J5`). All 13 provinces/territories are in `core/config/constants.ts`.

## Conventions

- **Standalone components only.** Templates and styles are written inline in the `@Component` decorator. Use Angular control-flow syntax (`@if`, `@for`, `@switch`), not `*ngIf`/`*ngFor`.
- **Signals over RxJS for component/service state.** Use `inject()`, not constructor DI. Use `input()`/`output()`, not the `@Input()`/`@Output()` decorators.
- Reactive forms. For `disabled` controls, read with `getRawValue()` — `.value` omits them.
- **Never write a backtick inside an inline `template`/`styles` string**, not even in an HTML or CSS
  comment. It closes the template literal and the compiler reports a nonsensical error somewhere else
  (`TS2304: Cannot find name 'styles'`). Write `role=status`, not the code-quoted form.
- A `<button>` may only contain phrasing content — no `<div>`/`<p>` inside a disclosure toggle.
- **The UI is trilingual (see i18n below); the code is Spanish.** Identifiers, comments, route paths (`/completar-perfil`, `/escaner`) and DB enum values (`cliente`, `disponible`) stay in Spanish. Match the surrounding language when editing a file — but never hard-code a user-visible string.
- The app was built in numbered phases ("Fase 1…8"); some comments still reference them.

## Hosting

Vercel project `rentaree` (`prj_9mIf6WBO45gZJ6z5OHnTCQyuEQJv`) in the team **"emilio21's projects"**
(`emilio21-s-projects`, `team_H4qlp3WPt8ZZ0KBbaJVpkFDz`). The GitHub repository is
`emiliopastora-source/rentaree-quebec-canada-A18-v01`.
- **Both moved by 2026-12-21.** The project used to be in `harold-mynhar-s-projects` and the repository was
  `mynhar/rentaree-quebec-canada-A18-v01`; GitHub still redirects the old URL. The Vercel MCP tools need the new
  team's `teamId`: with the old slug they answer "Project not found".
- **Since the move, a push to `main` does not deploy.** The project is still connected to the repository (Settings →
  Git shows it, connected 2026-07-04), but Vercel no longer hears about pushes: `b8addff` (2026-12-08) got Vercel's
  statuses and deployment on GitHub, `03485c6` (2026-12-21) got nothing.
  - Probable cause: Vercel's GitHub App is not installed on the new owner, `emiliopastora-source`, a personal account.
    Only that account can install it (`mynhar` has push access, not admin). Once installed with access to this
    repository, every push to `main` should deploy again; check that the next commit gets a "Vercel" status on
    GitHub, and then say so here.
  - The repository is public, so Vercel can still build it without the app. Until then, production is deployed by
    hand with the Vercel MCP `create_deployment` tool: `project` = the id above, `target: 'production'`, and
    `gitSource` `{ type: 'github', repoId: 1289664964, ref: 'main', sha: <commit> }`. That is how `03485c6` went out
    on 2026-12-21.
- **Domains.** `rentaree.ca` is the primary domain. `www.rentaree.ca` redirects to it (308), and `rentaree.vercel.app`
  serves the same deployment.
- **DNS lives in Vercel, not GoDaddy.** The domain is registered at GoDaddy, but its nameservers are
  `ns1`/`ns2.vercel-dns.com`. Vercel holds the records (its automatic ALIAS for the apex and `*`) and the Let's Encrypt
  certificate, which it renews itself. A DNS record (email, verification) is added in Vercel.
- **The Vercel domain needs `zone: true`.** Linking it to the project left it at `false`, and Vercel's nameservers
  refused every query for 16 hours. It was fixed on 2026-12-08 with `PATCH /v3/domains/rentaree.ca`
  (`{"op":"update","zone":true}`) through the Vercel CLI (`vercel api`): no Vercel MCP tool makes that call.
- **Supabase Auth** must keep `https://rentaree.ca` as its Site URL and `https://rentaree.ca/mapa` in its redirect
  allowlist (see the post-login landing above).
- **Security headers** live in [vercel.json](vercel.json): `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
  `Permissions-Policy` (geolocation only for the app itself, which the listing's "Près de moi" uses), and a CSP that only sets
  `frame-ancestors`, `base-uri`, `object-src` and `form-action`.
  - It doesn't restrict where scripts, styles or images load from yet. A full CSP has to allow Supabase (https and
    wss), OpenFreeMap, Nominatim, Google avatars, the Matterport/Kuula/Polycam iframes and thumbnails, and MapLibre's
    `blob:` workers. Angular's critical-CSS inlining also needs an inline `onload` handler. Test it in the browser
    before deploying it.
  - A `script-src` without `'unsafe-inline'` would also block `javascript:` URLs, a second line of defence behind
    `urlRecorrido()`.
- **Cache.** Files whose name carries the build hash (`main-`, `polyfills-`, `chunk-` and `styles-XXXXXXXX.js/.css`,
  and everything under `/media/`) are served `public, max-age=31536000, immutable` (rules in `vercel.json`, since
  2026-12-22). Everything else keeps Vercel's default (`max-age=0, must-revalidate`): `index.html`, the
  translations and the unhashed `/maplibre.css` must be revalidated.
  - Since Angular 22 the 8-character hash mixes upper and lower case with `-` and `_` (`chunk-Dh-SHy4t.js`), so the
    pattern accepts `[A-Za-z0-9_-]{8}`. Angular 18 used upper-case hex only.
  - The `source` patterns use `path-to-regexp` 6, as Vercel does. Before changing one, test it with that version:
    a wrong pattern either misses the files or caches an unhashed one for a year.
  - Don't restrict `gyroscope`, `accelerometer`, `fullscreen` or `xr-spatial-tracking` in `Permissions-Policy`:
    the 3D tour iframe receives them through its `allow` attribute.
- **Search engines.** `public/robots.txt` keeps account and management pages out of the index, and
  `public/sitemap.xml` lists the fixed public pages. Property pages are not in the sitemap: listing them needs a
  sitemap generated from the database.
  - `index.html` carries a meta description and Open Graph tags, in French.
  - With no server-side rendering they are the same on every page, so a shared property link previews as the
    site, not as that listing.

## Supabase

Project ref `tynndbmnxeuhqasyppnq`.
- **Organization.** The project lives in **"emiliopastora-source's Org"** (`rpdrirgbahymfkwbqamw`), together with an
  unrelated project, `Estimation3D`. It moved there with the Vercel project and the repository.
- **The Supabase MCP connector reaches only the one organization chosen when it was authorized.** Authorized for
  "mynhar's Org", it refused this project ("You do not have permission"), even though the user is an admin of
  the new organization. It was reconnected for `emiliopastora-source` on 2026-12-22. If the refusal comes back,
  reconnect it in claude.ai's connector settings and pick that organization on Supabase's authorization page.
- **Migrations are in [supabase/migrations/](supabase/migrations/)** (since 2026-12-22): one file per migration,
  `<version>_<name>.sql`, copied from `supabase_migrations.schema_migrations`.
  - A new one is applied with the MCP `apply_migration` tool, then saved there under the version the database gave
    it.
  - They are not a full schema: the tables, their first policies and `handle_new_user` predate them. The baseline
    below is what rebuilds the database.
  - **Dry-run a migration first.** Send it in one `execute_sql` call that ends in a `do` block which runs the
    tests and then raises an exception, so the whole call rolls back (see "Testing the policies in SQL" under
    Storage).
  - The connector asks the user to confirm SQL that changes the schema, and the confirmation expires after
    10 minutes.

**Baseline schema** ([supabase/esquema/](supabase/esquema/), since 2026-12-23). It rebuilds the database's structure,
not its data or its Auth settings.
- **Three files:**
  - `esquema.sql` is `supabase db dump` of `public` and `private`, post-processed by
    [esquema-base.mjs](scripts/esquema-base.mjs).
  - `plataforma.sql` holds what the dump leaves out because `storage` and `auth` belong to the platform: the four
    buckets, the `storage.objects` policies and the app's two triggers on `auth` (`on_auth_user_created`,
    `on_identity_foto_google`). It is kept by hand, and it can be applied twice.
  - `huella.sql` gives one fingerprint per category (columns, functions, policies, triggers, grants…), to compare
    two databases.
- **It is a snapshot, not a migration.** Changes still go through `supabase/migrations/`. After one, run
  `node scripts/esquema-base.mjs`, which needs the Supabase CLI logged in (`supabase login`). A migration that
  touches the buckets, the Storage policies or the `auth` triggers also updates `plataforma.sql` by hand.
- **The script fixes two things that keep the raw dump from restoring correctly:**
  - It drops the `SET (pg_attver=…)` lines, a platform artefact that a standard Postgres refuses.
  - It adds a general `REVOKE` before the grants. Supabase grants everything created in `public` to `anon`,
    `authenticated` and `service_role` by default (the dump's `ALTER DEFAULT PRIVILEGES`), and `pg_dump` writes the
    grants but not the revokes the migrations made. Restored without it, `anon` could read all of `properties`
    (`contact_*` included), `auditoria_admin` and `expediente_counters`, and execute the write RPCs.
- **Verified on 2026-12-23 against a local Supabase.** Every category of `huella.sql` matched production. A smoke test
  passed too: the profile trigger, the Google photo, the expediente, RLS, Storage, and `anon` without the contact.
  To repeat it:
  - Run `supabase init` in a scratch folder and give it its own `project_id`. This repo has no `config.toml` on
    purpose: `supabase start` would apply `supabase/migrations/`, which can't build a database on their own.
  - Start it with `supabase start -x realtime,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`.
    Auth and Storage must run, because their own migrations create `auth.identities` and `storage.objects`.
  - Apply both files with `docker exec -i supabase_db_<project_id> psql -U postgres -v ON_ERROR_STOP=1 --single-transaction < <file>`.
  - Run `huella.sql` there and in production (MCP `execute_sql`) and compare. Then `supabase stop --no-backup`.
- **What is not in SQL:**
  - the Auth settings: Site URL, redirect allowlist, and the Google provider with its secret (see Hosting);
  - the Edge Function and its secrets, deployed from `supabase/functions/`;
  - the data, and the files in Storage.

URL and anon key are committed in [environment.ts](src/environments/environment.ts) / [environment.development.ts](src/environments/environment.development.ts) (the anon key is public by design; rely on Row Level Security for authorization). When changing tables, update both the DB and `database.types.ts`.

Tables: `profiles`, `properties`, `property_media`, `property_dimensions`, `scan_requests`, `expediente_counters`,
`auditoria_admin`.
Realtime publication (`supabase_realtime`): `properties`, `property_media`, `scan_requests` (migration
`realtime_carte_vivante`). `property_dimensions` is left out on purpose: saving rooms always updates their
property (the area trigger), which already fires an event. A table added there must have RLS with a `SELECT` policy,
because Realtime filters each subscriber's events with it.
Storage buckets: `property-photos`, `property-videos`, `floor-plans`, `avatars`.

**Visitors without a session (`anon`, migration `lectura_publica_anon`).** Every policy before it targets
`authenticated` only, so the restrictive `*_solo_activos` ones don't apply to `anon`.
- **Reading.** `properties_select_publico` lets `anon` read `status = 'disponible'`.
  `media_select_publico` and `dimensions_select_publico` let it read the media and rooms of those properties. They
  use an inline `exists` on `properties`, which goes through `anon`'s own policy, not the `private` helpers.
- **No contact.** On `properties`, `anon` has a *column* grant: every column but `contact_*`. So `select=*` as
  `anon` fails with 42501, and `PropertyService` asks for `COLUMNAS_PUBLICAS` when there is no session (`*` when
  there is one).
  - That list and the grant must change together.
  - `buscar_propiedades` (the listing's search, below) always returns those public columns, with a session too: it
    names them one by one, because it runs with the caller's rights. A column the cards need goes into that function
    as well.
  - **A new column of `properties` is not readable by `anon` until it is added to the grant.**
  - Realtime filters each event's columns with `has_column_privilege`, so `anon` never receives the contact there
    either.
- **No writing.** `anon` has no INSERT/UPDATE/DELETE/TRUNCATE on `properties`, `property_media`,
  `property_dimensions` and `scan_requests`, and no write policy on them.
- `anon` keeps table SELECT on `scan_requests` and `profiles`, but no policy gives it a row. The app doesn't even
  ask for them without a session (the map's "Aujourd'hui" visits, the detail's scan visit).
- Photos load for visitors because the buckets are public (`getPublicUrl`).

**Functions and the API surface** (migrations `seguridad_funciones_trigger`, `expediente_counters_sin_acceso`,
`funciones_rls_privadas` and `pg_trgm_a_extensions`). PostgREST publishes every function in `public` at
`/rest/v1/rpc/<name>` for whoever holds EXECUTE, so:
- **RLS helpers live in the `private` schema**, which the API doesn't expose: `private.is_admin()`,
  `is_active()`, `has_role()`, `can_edit_property()`, `can_view_property()`, `can_measure_property()` and
  `can_edit_property_path()`.
  `authenticated` keeps USAGE and EXECUTE, because RLS, Realtime and Storage evaluate the policies with that
  role. `anon` has neither: its policies (below) don't call them.
  - Policies reference a function by OID, so they survive a schema move. **Function bodies reference it by
    name**, so a new helper calls `private.x()` with the schema written out.
  - **In a policy, write `(select auth.uid())` and `(select private.is_admin())`**, not the bare call (migration
    `politicas_rls_initplan`, 2026-12-23). Postgres then evaluates them once per query instead of once per row.
    A helper that takes a column, such as `private.can_edit_property(property_id)`, stays bare. Supabase's
    performance advisor flags a bare `auth.uid()` as `auth_rls_initplan`.
  - The `SECURITY DEFINER` ones have to stay that way. `is_admin()` reads `profiles`, whose own policy calls
    `is_admin()`, so with invoker rights the check would recurse forever.
- **Trigger functions** (`generate_expediente`, `handle_new_user`, `protect_role_change`, `set_updated_at`, and
  in `private` `sincronizar_foto_google`, `proteger_columnas_propiedad`, `proteger_columnas_solicitud`,
  `recalcular_superficie`, `proteger_superficie_medida` and `auditar_admin`) have EXECUTE revoked from `anon`/`authenticated`. PostgreSQL doesn't check
  EXECUTE when a trigger fires.
- **A new function in `public`** gets EXECUTE for `anon` and `authenticated` by default. Revoke it unless the
  app really calls it by RPC. The app calls four:
  - `guardar_recorridos`, `guardar_medidas` and `asignar_escaner`, which only `authenticated` may execute;
  - `buscar_propiedades` (migration `buscar_propiedades`), which `anon` may execute too, because browsing is public.
    It is `SECURITY INVOKER` and reads only what RLS lets the caller see. It returns `{ total, propiedades }`: the
    number of listings that match, and the page asked for (`p_desde`, `p_cantidad`). It filters by text (an escaped
    `ilike`), types, price, "only mine" and "only scanned", and sorts by `recientes`, `cerca` (haversine from
    `p_lat`/`p_lng`), `precio-asc` or `precio-desc`, with the newest first on a tie. `p_medios: false` leaves out
    the photos and rooms (the map's pins).
- **`expediente_counters`** has no table grants for `anon`/`authenticated` and a deny-all policy. Only the
  `generate_expediente` trigger touches it, running as the table owner.
- **`pg_trgm`** lives in `extensions`, which is on the database `search_path`. The `idx_properties_*_trgm`
  GIN indexes behind the listing's `ilike` search are unaffected.
- **The remaining advisor warning is leaked-password protection** (HaveIBeenPwned). It is an Auth setting
  that only exists on the Pro plan and above.

**Storage** (migrations `storage_por_propiedad`, `storage_limites_buckets` and `avatares_perfil`):
- **Every property file lives under its property:** `<bucket>/<property id>/<file>`. That first folder is what
  authorizes. A new upload path must keep that shape, or the policies will refuse it.
- **Writing follows the property.** Uploading, overwriting and deleting are allowed only to whoever can edit
  the property: its owner, its assigned scanner, or an admin. `private.can_edit_property_path(name)` checks
  this by wrapping `can_edit_property()`. A path that doesn't start with a uuid is refused.
- **Admins** may also view and delete orphaned files, whose property no longer exists.
- **The SELECT policy is required for `remove()`.** Storage needs SELECT as well as DELETE to delete, and
  without it `remove()` silently deletes nothing. That is how two orphans were left in `property-photos`.
  Public reads (`getPublicUrl`) bypass RLS, because the buckets are public.
- **Testing the policies in SQL.** Run the test as `authenticated` with `request.jwt.claims` set to the user. Run it
  inside a `do` block that ends with `raise exception` carrying the results, so every write is rolled back.
  - A plain `DELETE` on `storage.objects` fails with 42501 ("Use the Storage API instead"). The
    `protect_objects_delete` trigger refuses it unless `storage.allow_delete_query` is `'true'`, which the Storage
    API sets for its own deletes.
  - To test a DELETE policy, set it locally with `set_config('storage.allow_delete_query', 'true', true)`.
    Never set it outside a test that is rolled back.
- **The policy names are historical.** The policies kept their `storage_*_auth` names because the MCP role
  (`postgres`) may create and alter policies on `storage.objects` but can't rename them: it doesn't own the
  table. The SELECT policy is `storage_select_editor`.
- **Property photos are re-encoded in the browser before upload** (`reducirFoto()` in
  [imagenes.ts](src/app/core/util/imagenes.ts), called by `PropertyService.uploadPhotos()`).
  - The long side is cut to 2048 px (`FOTO_LADO_MAX`) and the photo becomes a JPEG at quality 0.85. A 3 MB phone
    photo becomes about 0.5 MB.
  - The canvas drops the EXIF metadata: GPS position, device and date. The EXIF orientation is applied first, so
    the photo is not turned.
  - The picker therefore accepts files up to 20 MB (`PHOTO_MAX_BYTES`). If the browser cannot decode one, the
    original is uploaded, but only if it fits the bucket (`PHOTO_BUCKET_MAX_BYTES`).
  - Photos uploaded before this keep their original size and EXIF.
- **Bucket limits** mirror `constants.ts`:
  - `property-photos`: JPEG, PNG or WebP, up to 8 MB (`PHOTO_BUCKET_MAX_BYTES`);
  - `property-videos`: MP4, WebM or MOV;
  - `floor-plans`: images or PDF;
  - `avatars`: JPEG, PNG or WebP, up to 2 MB.
  There is no SVG or HTML, because a public bucket would serve it as is. Change both sides together.
- **Avatars follow the user, not a property.** Each file is `avatars/<user id>/<uuid>.jpg`.
  - The `avatars_*_propio` policies let each user read, upload, overwrite and delete only inside their own folder.
  - Since migration `avatares_admin` they also let an admin in. An admin may read and delete any file in the
    bucket, but may upload or overwrite only inside the folder of a profile that exists. The names are historical
    (MCP can't rename policies on `storage.objects`).
  - `FotosPerfilService` ([fotos-perfil.service.ts](src/app/core/util/fotos-perfil.service.ts)) does the upload,
    the profile update and the cleanup for both `/perfil` and the admin. It reads the current `avatar_path` from
    the database, not from a copy in memory, so it removes the right old file even if the photo changed in
    another session.
  - `profiles.avatar_path` holds that path. The `profiles_avatar_path_propio` check constraint refuses a path
    outside the row's own folder.
  - The browser crops the chosen image to a centred square and re-encodes it as a 512 px JPEG
    (`recortarAvatar()` in `fotos-perfil.service.ts`, honouring EXIF orientation). That is why the app accepts
    files up to 15 MB while the bucket allows 2 MB.
  - A new photo gets a new name; the profile is updated, and only then is the old file removed. If the profile
    update fails, the new file is removed instead. Unique names also mean the browser cache never shows a
    stale photo.
- **A Google account shows its Google photo** until the user uploads their own (migration `avatar_google`).
  - The `on_identity_foto_google` trigger on `auth.identities` runs `private.sincronizar_foto_google()`. It copies
    `identity_data.avatar_url` into `profiles.provider_avatar_url` when the identity is created and each time Auth
    refreshes it at sign-in, so the photo follows the Google account.
  - The source is `auth.identities`, never `raw_user_meta_data`. The user can rewrite the latter with
    `auth.updateUser({ data })`; Google writes the former.
  - The `profiles_provider_avatar_url_google` check constraint accepts only `https://lhN.googleusercontent.com/`
    URLs. The trigger stores null for anything else, and it catches its own errors, so it can never break a sign-in.
  - Removing one's own photo brings the Google photo back ("Revenir à la photo Google").
  - `app-avatar` asks Google for twice the displayed size (the `=sNN-c` suffix), with `referrerpolicy=no-referrer`.

**Audit log of admin actions** (`auditoria_admin`, migration `auditoria_admin`, 2026-12-23). Each row is who
(`actor`), what (`accion`, `detalle`) and on whom or which listing (`objetivo`), with a timestamp (`creado`).
- **Two writers, no overlap:**
  - The `admin-usuarios` Edge Function inserts its own actions with `service_role` (below).
  - The `private.auditar_admin()` trigger records what an admin changes with their own session: another user's
    profile (`profiles_auditar_admin`: the role select in `/admin`, the photo from `user-dialog`) and who owns or
    scans a listing (`properties_auditar_admin` on `owner_id`/`scanned_by`, which `asignar_escaner` writes).
  - The trigger ignores `service_role` writes (no `auth.uid()`), an admin's own profile, non-admins and updates
    that change nothing.
- **What is stored.** `detalle.campos` names the fields changed. Only `role`, `active`, `owner_id` and
  `scanned_by` also keep the old and new values (`{ de, a }`); names, phone, email and photo appear as `true`.
- **Who reads and writes it.**
  - Active admins may SELECT (policy plus the restrictive `auditoria_admin_solo_activos`).
  - `authenticated` has no INSERT, UPDATE or DELETE, and `anon` has no privilege at all.
  - `service_role` may only SELECT and INSERT, so even the Edge Function cannot rewrite history. Cleaning up rows
    is done in SQL as the table owner.
- **Admins read it in `/admin`, in the "Journal" tab** (since 2026-12-23, see the Admin section of the redesign).

**Edge Function `admin-usuarios`** ([supabase/functions/admin-usuarios/index.ts](supabase/functions/admin-usuarios/index.ts)).
Creating a user, changing their sign-in email or password, and banning need the `service_role` key, which must
never reach the browser, so they run here. Angular calls it only through
[usuarios.service.ts](src/app/features/admin/usuarios.service.ts) (`crear`/`actualizar`/`desactivar`/`activar`).
- **The repo is the source of truth.** Deploy it with the Supabase MCP `deploy_edge_function` tool, with
  `verify_jwt: true`. `tsconfig.json` excludes `supabase/functions` (it is Deno code).
- **Its tests run in Node** ([prueba.mjs](supabase/functions/admin-usuarios/prueba.mjs), `npm run test:funciones`,
  and in CI). They bundle `index.ts` with esbuild, which `@angular/build` already brings, swap supabase-js for an
  in-memory fake and check CORS, the permission checks and what is recorded. They touch no database.
- **It trusts nothing from the client.** It validates the JWT against Auth and requires the caller to be an
  *active* `administrador`. It validates every field, and refuses an admin's own role change or deactivation.
- **CORS answers only the app's origins** (since 2026-12-23): `rentaree.ca`, `www.rentaree.ca`, `rentaree.vercel.app`
  and `http://localhost:<any port>`. It used to send `*`. The admin's JWT is the real protection; this only keeps
  other sites from calling it from a browser. A new domain, or a Vercel preview that must manage users, goes into
  `ORIGENES`.
- **It records each action** in `auditoria_admin` once it is done (`crear_usuario`, `actualizar_usuario` with the
  fields changed, `desactivar_usuario`, `activar_usuario`).
  - A half-done action is recorded too: Auth changed but the profile failed (`perfil: false`), or the profile
    deactivated but the ban failed (`ban: false`).
  - If the insert fails, the action still answers ok and the error goes to the function's logs.
- **New users** get `email_confirm: true` and a temporary password the admin passes on. The dialog generates one.
  There is no "forgot password" flow; an admin sets a new password from the user's profile, and the user can
  then change it at `/perfil`.
  - An email invitation (the user sets their own password) and "mot de passe oublié" both need a custom SMTP
    provider first. Supabase's built-in email only reaches the project team's addresses.
- **Errors come back as `{ error: code, message }`.** `UsuariosService` turns them into `ErrorAdmin`, and
  `user-dialog` maps the code to an `admin.user.errors.*` key. Auth's own codes (`email_exists`,
  `weak_password`) pass through unchanged.

## Roadmap

The three features that were specced in `prompts-claude-code.md` are all shipped (that file was deleted
from the working tree; recover it with `git show HEAD:prompts-claude-code.md` if you need the original
briefs):

1. ~~**Photo upload**~~ — [photo-picker.component.ts](src/app/features/properties/shared/photo-picker.component.ts).
2. ~~**i18n**~~ — Transloco, trilingual FR/EN/ES (see the i18n section above).
3. ~~**Editing properties**~~ — see below.

**Editing** reuses the *same* [property-form.component.ts](src/app/features/properties/property-form/property-form.component.ts)
rather than duplicating it: route `/propiedad/:id/editar` binds `id` (via `withComponentInputBinding`), and
`isEdit()` is simply `!!id()`. In edit mode the form preloads the property, shows the `expediente` read-only
(the DB trigger owns it), exposes `status` so an owner can pull a listing off the market, hides the scan
request (that lives in the scanner panel afterwards), and submits `update()` instead of `create()`.

`canEditProperty()` in [property.service.ts](src/app/features/properties/property.service.ts) is a **mirror of
the `properties_update` RLS policy, used only to show or hide the Edit button** — the database is what
actually authorizes. Verified against the live DB: the owner's update touches 1 row; a non-owner
non-admin's update touches 0.

### GUI redesign — "Lin & Bronze" (2026-11-28)

The redesign replaced the earlier "Teal Trust Marketplace" system (Plus Jakarta Sans/Inter/IBM Plex Mono,
teal accent, dark mode); `design.md` and `tokens.css` from an even older system were deleted. What each
screen became:
- **Landing:** own CSS grid, bento "what a listing includes", reveal on scroll.
  - Since 2026-12-21 its top menu is the app's shared top bar (see Architecture). Its own menu, with the section
    anchors, is gone.
- **Auth:** Material forms with per-field errors.
- **Listing (`/propiedades`, `features/properties/listado/`):**
  - A dense toolbar: search, filter chips, sort, and a three-way view toggle.
  - Filters open in a bottom sheet on mobile.
  - **Three views:**
    - **cards** (default): a card grid, no map;
    - **cards + map** (split): side by side from 1024px; below that, the map on top (42%) and compact cards
      underneath;
    - **map only**: a floating preview card for the tapped pin. A pin whose card is not loaded yet fetches it
      (`tarjeta()`), so the preview shows its photo and badges.
  - **The view lives in the URL** (`?vista=dividida|mapa`, bound through `withComponentInputBinding`).
    `setMode()` changes it with `replaceUrl`, so Back from a detail page restores the view without stepping
    through every toggle. A fresh visit always opens on cards.
  - **So do the filters and the sort,** so Back restores the search and a search can be shared:
    - `q`, `tipo` (a comma list), `min`, `max`, `medidas=1`, `mias=1` and `orden` (absent for
      `relevantes`; `cerca` for "Près de moi").
    - They are read from the snapshot when the component is created, and written back by the
      `sincronizarUrl` effect, also with `merge` and `replaceUrl`.
    - Unknown values are dropped, and `mias` applies only with a session.
  - **Each search is numbered** (`peticion`). A slower earlier response that arrives after the latest one is
    discarded, rather than overwriting the results.
  - **The database filters, sorts and paginates** (`PropertyService.buscar()`, RPC `buscar_propiedades`, since
    2026-12-23). Until then the browser fetched every listing and sorted it, and "only scanned" was applied there.
    - The list loads 24 cards at a time (`PAGINA`, which fills 2, 3 or 4 columns). "Voir plus d'annonces" appends
      the next page, under "N sur M annonces". There is no infinite scroll: the user decides when to load more.
    - After "Voir plus", focus moves to the first new card's link, and only the new cards animate. The button uses
      `disabledInteractive` while loading, so it keeps the focus.
    - A failed "Voir plus" shows an error snackbar and keeps the cards already shown. A page that arrives after the
      search changed is dropped.
    - **The map shows every match, not just the loaded cards.** Its pins come from a separate light call
      (`medios: false`), made only when a view with the map is shown, and again only when the filters change.
  - **The location is never asked for on opening.**
    - It is used only if the browser already allows it (Permissions API); `relevantes` then sorts by distance
      (`cerca` in the database). Without it, `relevantes` is the newest first.
    - Otherwise the user picks "Près de moi" (`cerca`) in the sort select, and only then does the browser ask.
    - If they refuse, an error snackbar says so and the select goes back to the previous order.
    - An `orden=cerca` in the URL without that permission falls back to `relevantes`.
  - The map is created only in the views that show it (`@if`). Switching between split and map-only keeps the
    same MapLibre instance, which resizes with its container.
  - The toggle shows text from 1600px; below that it shows icons, with the text kept for screen readers and in
    a tooltip. At 1440px the labels pushed the quick filters out of view.
- **Detail:**
  - **Loading.** The page shows as soon as the property arrives. The scan visit and the nearby properties then
    load in parallel, without holding it back. A `carga` counter drops the answers of a previous property,
    for when a nearby one is opened before they arrive.
  - **Nearby properties** (`nearby()`) are the 60 closest available listings, sorted by the database, shown 6 at a
    time. Without coordinates, the newest.
  - `mat-tab-group` viewer: photos, 3D tour, floor model, plan.
  - KPI strip and a measured-rooms `mat-table`; tapping a room focuses it in the model.
  - Sticky contact card on desktop, and a call bar on mobile.
  - For the owner or an admin: "Retirer l'annonce" with an inline confirmation, and "Remettre en ligne" while
    withdrawn.
- **Form:** Material fields with `mat-error`, and a sticky save bar.
  - **Unsaved changes are protected.** Leaving with a modified field or a chosen photo asks for confirmation
    (`hayCambiosSinGuardar()`, `cambiosSinGuardarGuard`). Closing or reloading the tab triggers the browser's own
    warning (`beforeunload`).
  - Neither asks while saving, nor after a listing is created.
- **Scanner:**
  - A KPI strip (next visit, to do, done).
  - Disclosure cards with a calendar tile for each visit.
  - Material fields for tours and rooms; tour-host errors show under the field and take focus.
  - A saved tour from a host that is not allowed is not drawn: its card says why and keeps its remove button.
  - Two save buttons (2026-12-22): "Enregistrer et terminer" also marks the visit `completado`; "Enregistrer sans
    terminer" leaves its status as it was, for a scan finished another day. The second shows only while the visit
    is `solicitado` or `agendado`. The pressed button shows the progress; the other stays disabled.
  - Saving without completing is not a hidden draft: the rooms and tours are visible on the listing as soon as they
    are saved, because they don't depend on the visit's status. A real draft would need a database change.
  - A determinate progress bar while uploading, and a snackbar acknowledgment.
- **Admin:**
  - A KPI strip, and `mat-tab-group` with `mat-table` (sticky first column; stacked cards on mobile).
  - Per-row `mat-select`s that save instantly, with the self-role locked.
  - A schedule dialog with a datepicker and 30-minute time slots.
  - **User management (2026-11-29):**
    - The users tab has a "Nouvel utilisateur" button, a search field and an Actifs/Désactivés filter.
    - **Two views, Vignettes (default) and Liste,** switched by a `mat-button-toggle-group`. The choice is a
      signal, not in the URL, so it resets on each visit.
      - A card shows the photo, the name, the status chip, the email and phone, the role select and "Voir la fiche".
      - The list is the `mat-table`.
      - Both views share the search, the filter and the instant role change. The admin's own role select is
        disabled in each of them.
    - Each row or card shows a status chip and a "Voir la fiche" button that opens `user-dialog`.
    - The dialog has three modes: view, edit and create. Deactivating or reactivating asks for an inline
      confirmation that takes focus.
    - Errors stay in the dialog's persistent `role=alert`. Success closes the dialog and shows a snackbar.
    - **Photo (create and edit).** The photo is staged in the dialog and saved with the record, so Cancel discards
      it.
      - The preview follows the name as it is typed (initials) and shows the chosen file through an object URL.
      - "Revenir à la photo Google" / "Retirer la photo" and "Annuler ce changement" only change what Save will
        do. A note with `aria-live` announces each change.
      - Save writes the account first, through the Edge Function, then the photo, because creating needs the
        new id. A photo-only edit skips the Edge Function.
      - If the photo fails after the account is saved, nothing is rolled back. The dialog closes with
        `creadoSinFoto`/`guardadoSinFoto`, and `/admin` shows an error snackbar.
    - Inactive scanners stay in the assignment select as disabled options, because they may still hold visits.
  - **Journal (2026-12-23):** the third tab shows `auditoria_admin`, the newest first
    ([registro.component.ts](src/app/features/admin/registro.component.ts)).
    - Columns: date, action, who did it, the account or listing it concerns (a listing links to its page), and the
      details: each field changed, with the old and new value where one is stored ("Rôle : Client → Technicien").
      Partial actions recorded by the Edge Function show an error chip (`perfil: false`, `ban: false`).
    - Names come from the profiles `/admin` already loaded; listings are fetched for the rows that cite one. An id
      with no profile shows its first 8 characters.
    - 50 rows at a time (`PAGINA_REGISTRO`), paged by `id` rather than by offset, so an action recorded while
      reading never repeats a row. "Voir plus" moves the focus to the first new row's date.
    - The tab content is created when it is opened (`matTabContent`), so each visit reads the log again.
    - A failed load says so in the `role=status` line, with "Réessayer"; it is never shown as an empty log.
- **Carte vivante (2026-11-29):** a new post-login landing at `/mapa` (see the visual system). The header gained
  its "Carte vivante" link.
- **Mon profil (2026-11-29):** `/perfil`, reached from the header's account menu.
  - **Identity card** (sticky on desktop): the photo, the name and role, the sign-in email (read-only, with a note
    to contact the administration), and the member-since date.
  - **Photo.** It saves as soon as a file is chosen, so success and failure are announced with a snackbar.
    Focus returns to the photo button, because the pressed one is disabled or removed meanwhile.
    A Google account starts with its Google photo, and a note says where it comes from.
  - **Coordonnées** and **Mot de passe** are forms with their own button. Their errors stay in a persistent
    `role=alert`, and success shows a snackbar.
  - **Préférences** holds the language select, applied at once.
  - **Password change.**
    - A Google-only account has no password, so it simply sets one.
    - Otherwise the current password is checked by signing in with it, and it is also sent as
      `current_password`. Auth only enforces that field when the project's "Require current password when
      changing password" setting is on.
