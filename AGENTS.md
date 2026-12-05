This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Plan de releases

El roadmap está en `docs/RELEASES.md`. Cuando el dueño pida "aplicá release N":
antes de escribir código, publicá un artifact de esa release con alcance,
maquetas, cambios de datos, riesgos y las decisiones/información pendientes
(con opciones y recomendación). Programá sólo los ítems con decisiones
respondidas, en una rama `release-N` con PR hacia `develop`, y aclará si la
entrega va por EAS Update o necesita APK nuevo. Actualizá la tabla "Estado".

## Ramas y entrega

- `develop`: integración y pruebas. Se prueba **local** con `npx expo start`
  (Expo Go) contra un **Supabase local** (`npm run db:start`, Docker), separado
  de producción. No genera APK ni publica actualizaciones.
- `main`: **producción** (la app instalada en los celulares de la familia).
  Sólo entra por PR desde `develop`. Cada push a `main` corre
  `.github/workflows/deploy-production.yml`, que publica un EAS Update en el
  canal `production`.
- APK: sólo desde `main`, con `npx eas-cli@latest build -p android --profile production`.
  Hace falta cuando un cambio toca algo nativo (dependencia nativa, ícono,
  splash, plugins de app.json): con runtime `fingerprint` la actualización no
  llega a APKs incompatibles. Avisá siempre si un cambio requiere APK.

## Base de datos: local y producción

- Configuración local en `supabase/config.jsonc` (CLI fija en 3.5.0 por los
  scripts `db:*`). Los mails locales se ven en Mailpit: http://127.0.0.1:44324.
- Cambios de esquema: `npm run db:new <nombre>` crea la migración; probala con
  `npm run db:reset` (rehace la base local con todas las migraciones).
- **Los datos de producción no se borran nunca.** Prohibido `db reset`, `--linked`
  con comandos destructivos, `drop`/`truncate` de tablas con datos o cualquier
  migración que pierda información. Las migraciones son **aditivas** (tablas,
  columnas con default, índices, funciones); un renombre o cambio de tipo se
  hace en pasos compatibles. `npm run db:*` sólo toca la base local.
- Datos de prueba sólo en la base local (`supabase/seed.sql`), nunca en producción.
- A producción (proyecto `wmttpotrcefuuobvucje`) las migraciones se aplican
  **recién al pasar a `main`**, y siempre antes de publicar el código que las
  usa. El historial de producción usa las mismas versiones que los archivos de
  `supabase/migrations`: si aplicás una con una herramienta que asigna otra
  versión, alineala después para que `supabase db push` no intente repetirlas.
