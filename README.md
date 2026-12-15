# Cuentas Claras (Gastos del Hogar)

App móvil (Android / iOS, y web) para registrar, visualizar y comparar mes a mes los gastos del hogar:
servicios, supermercado, tarjetas, impuestos, etc. Detecta variaciones porcentuales y te dice **dónde ajustarse**.

- **Expo SDK 58 + React Native 0.88 + TypeScript** (expo-router)
- **Supabase**: PostgreSQL + Auth + Realtime + Edge Functions, multi-dispositivo y compartido por hogar
- **Clean Architecture** + **Patrón Adapter** para la ingesta de gastos
- **Modo demo**: sin variables de Supabase, arranca con 7 meses de datos de ejemplo en memoria

## Inicio rápido

```bash
npm install
npm start            # Expo Go: escaneá el QR (modo demo si no hay .env.local)
npm test             # tests de dominio, adaptadores y casos de uso (vitest)
npm run typecheck
```

### Conectar Supabase

1. Crear el proyecto en Supabase y aplicar el esquema:
   ```bash
   npx supabase init            # si todavía no existe supabase/config.toml
   npx supabase link --project-ref <ref>
   npx supabase db push         # aplica supabase/migrations/*
   # (las categorías base vienen en una migración; seed.sql ya no es obligatorio)
   ```
2. `cp .env.example .env.local` y completar `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
3. **Mails de acceso en español** (Authentication → Emails → Templates en el panel de Supabase):
   - *Confirm signup*: asunto `Tu código para Gastos del Hogar`, cuerpo = `supabase/templates/confirmation.html`.
   - *Reset password*: asunto `Restablecé tu contraseña`, cuerpo = `supabase/templates/recovery.html`.
   Ambas envían un **código de 6 dígitos** que se escribe en la app (no un link: en una app móvil el link
   abre la Site URL, por defecto `localhost:3000`).
   Para mandar mails a cualquier persona y con remitente propio hace falta **SMTP propio**
   (Authentication → Emails → SMTP Settings; ej. Resend o Brevo): el SMTP de Supabase sólo envía a
   miembros del equipo del proyecto y con un límite de pocos mails por hora.
4. `npm start`. Se pide crear cuenta → confirmar con el código → crear hogar (o unirse con el código
   de invitación de otro miembro).

### Supabase local (desarrollo)

`develop` usa una base local en tu PC, separada de la de producción. Requiere Docker Desktop.

```bash
npm run db:start
```

Copiá `.env.example` a `.env.local` y poné la *Publishable key* que imprime ese comando. Después `npm start`
como siempre; en Expo Go la app usa sola la IP de tu PC. Otros comandos:

- `npm run db:reset`: rehace la base local con todas las migraciones y vuelve a cargar los datos ficticios.
- `npm run db:new <nombre>`: crea una migración nueva en `supabase/migrations`.
- `npm run db:stop`: apaga la base local.
- Studio (tablas y datos): http://127.0.0.1:44323 · Mails de prueba: http://127.0.0.1:44324

**Datos ficticios** (`supabase/seed.sql`, sólo local): hogar "Casa de prueba" con 18 meses de gastos
(~40 por mes, inflación simulada, fijos, consumos con Naranja, pendientes y eliminados). Cuentas:
`vos@cuentasclaras.test` y `mama@cuentasclaras.test`, contraseña `Prueba1234`.

Usa los puertos 44320–44329 (no los 543xx de otros proyectos Supabase). En Windows, si `db:start` falla con
*"An attempt was made to access a socket in a way forbidden"*, el puerto cae en un rango reservado por
Hyper-V/WSL: revisalo con `netsh interface ipv4 show excludedportrange protocol=tcp` y cambiá los puertos en
`supabase/config.jsonc`.

### Ramas, pruebas y producción

- **`develop`**: se prueba local con `npm start` (Expo Go). No genera APK.
- **`main`**: producción. Se actualiza sólo con un PR desde `develop`. Al mergear, GitHub Actions publica
  una actualización automática (EAS Update, canal `production`) que la app instalada descarga sola.
  Requiere el secreto `EXPO_TOKEN` en GitHub (expo.dev → Access tokens).
- **APK** (sólo desde `main`, cuando cambia algo nativo como el ícono o una dependencia nativa):

```bash
npx eas-cli@latest build -p android --profile production
```

Las variables de Supabase para el APK y las actualizaciones viven en el entorno `production` de EAS
(`eas env:set --environment production ...`).

## Arquitectura

```
┌──────────────────────────────────────────────────────────────────────┐
│ presentation/  (React Native: pantallas, componentes, hooks)         │
│ app/           (rutas expo-router: sólo componen pantallas)          │
└───────────────▲──────────────────────────────────────────────────────┘
                │ usa casos de uso vía DI
┌───────────────┴──────────────────────────────────────────────────────┐
│ application/   casos de uso + PUERTOS (ExpenseIngestionAdapter,      │
│                AuthService) + AdapterRegistry                        │
└───────────────▲───────────────────────────────▲──────────────────────┘
                │ implementan puertos            │
┌───────────────┴───────────────┐  ┌────────────┴─────────────────────┐
│ adapters/ingestion/           │  │ infrastructure/                  │
│  ManualExpenseAdapter  (MVP)  │  │  supabase/ (repos, auth, realtime)│
│  RecurringTemplateAdapter     │  │  memory/   (repos demo / tests)  │
│  WebScrapingAdapter  (futuro) │  └──────────────────────────────────┘
│  ApiBankAdapter      (futuro) │
│  PdfParserAdapter    (futuro) │        di/container.ts = Composition Root
└───────────────────────────────┘
                ▲ todo depende hacia adentro
┌───────────────┴──────────────────────────────────────────────────────┐
│ domain/  entidades, Period, puertos de repositorio,                  │
│          ExpenseAnalytics (variaciones, promedios, ranking), sin I/O │
└──────────────────────────────────────────────────────────────────────┘
```

```
src/
├── app/                         # rutas (expo-router)
│   ├── _layout.tsx              # providers + guardas de auth/hogar
│   ├── (tabs)/index.tsx         # Dashboard mensual
│   ├── (tabs)/stats.tsx         # Estadísticas y comparativas
│   ├── (tabs)/settings.tsx      # Hogar, medios de pago, conectores
│   ├── expense/new.tsx          # Carga rápida (modal)
│   └── expense/[id].tsx         # Edición
├── domain/
│   ├── entities/                # Expense, Category, PaymentMethod, RecurringTemplate, Household
│   ├── value-objects/           # Period, parseAmount
│   ├── repositories/            # interfaces de persistencia
│   └── services/                # ExpenseAnalytics, CategoryResolver
├── application/
│   ├── ports/                   # ExpenseIngestionAdapter, AuthService
│   ├── ingestion/               # AdapterRegistry
│   ├── dto/
│   └── use-cases/               # IngestExpenses, RegisterManualExpense, PrepareRecurringExpenses,
│                                # GetMonthlyDashboard, GetMonthlyStatistics, ManageExpense
├── adapters/ingestion/
│   ├── ManualExpenseAdapter.ts
│   ├── RecurringTemplateAdapter.ts
│   └── automated/               # BaseAutomatedAdapter, WebScraping, ApiBank, PdfParser, parsers/
├── infrastructure/
│   ├── supabase/                # client, mappers, repositorios, auth, realtime
│   └── memory/                  # repositorios en memoria + datos demo
├── di/container.ts
└── presentation/                # screens/, components/ (charts/), hooks/, providers/, theme/
supabase/
├── migrations/                 # esquema; sólo cambios aditivos
├── seed.sql                    # datos ficticios, sólo base local
└── templates/                  # mails de confirmación y recuperación
```

## Patrón Adapter: cómo fluye un gasto

```
Formulario     ─► ManualExpenseAdapter      ─┐
Plantillas     ─► RecurringTemplateAdapter  ─┤
PDF Naranja    ─► PdfParserAdapter          ─┼─► IngestExpenses ─► ExpenseRepository
Portal Edenor  ─► WebScrapingAdapter        ─┤   (validate → extract → resolver categoría
Banco          ─► ApiBankAdapter            ─┘    → deduplicar → persistir)
```

Cada adaptador implementa:

```ts
interface ExpenseIngestionAdapter<TInput> {
  readonly descriptor: AdapterDescriptor;          // id, sourceType, modo, capacidades
  validate(input: TInput): AdapterValidationResult; // sin I/O
  extract(input: TInput, ctx: IngestionContext): Promise<IngestionResult>; // → ExpenseDraft[]
}
```

Los adaptadores **no persisten**. Devuelven `ExpenseDraft` (con `categoryId` o una pista
`categoryHint` como `'luz'`/`'edenor'`) y el caso de uso resuelve categoría, período, y deduplica por
`(household_id, source_type, external_reference_id)`: reimportar el mismo resumen **actualiza** en lugar
de duplicar, y un gasto borrado no se reimporta.

### Importar facturas y resúmenes en PDF

Pantalla **Importar PDF** (ícono de documento en el Resumen, o Ajustes → Importar PDF). La app manda el
PDF a la Edge Function `pdf-text` (`supabase/functions/pdf-text`, pdf.js vía `unpdf`), que devuelve el
texto con las columnas alineadas; no guarda nada. El parser del proveedor
(`src/adapters/ingestion/automated/parsers/`) lo interpreta y el caso de uso `ImportStatement` propone
qué cargar: lo ya importado o parecido a algo cargado a mano arranca destildado, y si el mes tiene el gasto
fijo pre-cargado (estimado) se completa ese gasto en vez de crear otro. El PDF queda adjunto al gasto.

| Proveedor | Qué carga |
|---|---|
| Tarjeta Naranja | **Un solo gasto** "Tarjeta Naranja · resumen <mes>" en Tarjetas de Crédito, por lo que se elige pagar (total, Plan Z en 3 o en 2, pago mínimo u otro monto). Los dólares se suman a la cotización del resumen y el gasto queda estimado. Los consumos, cuotas, Plan Z, adicionales, comisión, IVA y sellos se guardan como **detalle** (tabla `expense_items`) y se ven en la pantalla del gasto. Propone quitar las compras ya cargadas a mano con la tarjeta (mismo monto, ±3 días). Avisa si el detalle no suma el total. |
| Luz EPEC | Total, 1.er vencimiento, kWh y bimestre (en notas) |
| Personal | Lo facturado en el mes (sin saldo anterior), vencimiento, nº de factura |
| Starlink | Cargos totales y fecha límite; pagado si "Total adeudado" es 0 |
| Agua (municipal) | Total y fecha del 1.er vencimiento; pagada si trae el sello del cajero |

Desplegar la función (al pasar a `main`):

```bash
npx supabase@3.5.0 functions deploy pdf-text --project-ref wmttpotrcefuuobvucje
```

En local, `npm run db:start` ya la sirve en `http://127.0.0.1:44321/functions/v1/pdf-text`.
Las pruebas de los parsers usan textos sintéticos (`src/__tests__/fixtures/statements.ts`): los PDF
reales nunca se suben al repositorio.

### Agregar un conector nuevo (ej. resumen PDF de Visa)

1. Escribir el parser: un objeto que implemente `StatementParser` (`canParse` + `parse` → `ParsedStatement`)
   y sumarlo a `STATEMENT_PARSERS` en `parsers/index.ts`.
2. Implementar el gateway real (`PdfTextExtractor`, `ScrapingGateway`, `BankApiGateway`), normalmente
   llamando a una Edge Function de Supabase (`supabase.functions.invoke(...)`). Las credenciales viven en
   Supabase Vault, nunca en el dispositivo.
3. Registrarlo en `src/di/container.ts`. **Ni la lógica de negocio ni las pantallas cambian.**

`src/__tests__/ingestion.test.ts` muestra el `PdfParserAdapter` funcionando de punta a punta con un
extractor simulado.

## Modelo de datos

| Tabla | Propósito |
|---|---|
| `households`, `household_members` | Hogar compartido; RLS por membresía; código de invitación |
| `categories` | Base del sistema (`household_id NULL`) + propias; jerarquía Servicios › Luz/Agua/Gas/Internet |
| `payment_methods` | Efectivo, débito, tarjetas (con día de cierre / vencimiento) |
| `recurring_templates` | Gastos fijos mensuales; `use_last_amount`, `preferred_source`, `source_config` |
| `expenses` | Gasto: `period` (mes imputado), `status`, `source_type`, `external_reference_id`, `raw_payload`, `is_estimated`, soft delete |
| `ingestion_runs` | Bitácora de ejecuciones de conectores automáticos |
| `budgets` | Presupuesto por categoría (o total con `category_id NULL`), versionado por mes (`valid_from`); `amount NULL` = sin presupuesto |
| `budget_alerts` | Avisos del 80 % / 100 % ya enviados (uno por hogar, presupuesto, mes y umbral) |
| `v_monthly_category_totals` | Vista agregada por hogar / mes / categoría |

RPCs: `create_household`, `join_household`, `generate_recurring_expenses` (idempotente), `claim_budget_alert`.
Buckets privados: `receipts` (comprobantes) y `exports` (exportaciones, se borran a la hora).
Realtime habilitado en `expenses` y `recurring_templates`.

### Pre-carga mensual automática

La app pre-carga los fijos al abrir el mes en curso. Además, la base lo hace sola el **día 1 a las 6:00**
(hora de Argentina) con `pg_cron` (migración `20261205000000_monthly_preload_cron.sql`, tarea
`cuentas-claras-precarga-mensual`). Las dos vías son idempotentes: no duplican gastos.

## Funcionalidades del MVP

- **Dashboard**: selector Mes/Año, total, pagado vs. pendiente, lista por categoría o cronológica con
  variación vs. mes anterior (▲ +12 % en rojo / ▼ −5 % en verde), marcar pagado con un toque.
- **Carga rápida**: monto, categoría/subcategoría, concepto, fecha, medio de pago, estado, notas,
  "Recurrente mensual".
- **Estadísticas**: "¿Dónde ajustarnos?" (ranking de subas), barras apiladas de 6 meses, dona de
  distribución, comparativa rubro por rubro (concepto / subcategoría / categoría) con anterior,
  promedio 3/6 meses y diferencia $ y %.

- **Vencimientos y avisos**: fecha de vencimiento opcional por gasto (las tarjetas con día de
  vencimiento configurado la proponen sola); tarjeta "Próximos vencimientos" en el Resumen; avisos
  locales (`expo-notifications`) el día anterior y/o el mismo día a la hora elegida en Ajustes. Se
  reprograman al cargar, editar o pagar un gasto. En web no hay avisos (sólo la tarjeta).
- **Categorías propias**: en Ajustes se crean categorías principales o subcategorías (ícono y color).
- **Acceso**: mostrar/ocultar contraseña, confirmación de contraseña con requisitos, confirmación de
  e-mail y recuperación de contraseña con código, errores en pantalla (también en web).
- **Buscar** (desde el Resumen): texto, mes elegido o todo el historial, filtros por estado, categoría y
  subcategoría y medio de pago.
- **Ajustes**: gastos fijos (editar, pausar, dar de baja), categorías propias y medios de pago (editar y
  archivar; las del sistema son fijas), hogar (miembros, código de invitación, gastos eliminados con quién y
  cuándo, restaurar) y cuenta (nombre, cambiar contraseña, borrar cuenta).
- **Apariencia**: modo Sistema / Claro / Oscuro (Ajustes), recordado entre sesiones. Iconografía de línea
  (Feather, `@expo/vector-icons`) en lugar de emojis; el campo `categories.icon` guarda el nombre del ícono.

- **Presupuestos** (Ajustes › Presupuestos): monto por categoría y total del mes, con sugerencia del
  promedio de 3 meses. Tarjeta en el Resumen con barras y avisos al 80 % y al 100 %; notificación local
  a quien carga el gasto que cruza el umbral (una vez por mes).
- **Estadísticas por año**: selector Mes/Año, total del año vs. el anterior en los mismos meses, barras
  por mes, categorías que más crecieron, mismo mes del año anterior y gasto por miembro (quién lo cargó).
  Interruptor **"En pesos de hoy"** con el IPC del INDEC (API pública de datos.gob.ar).
- **Exportar** (Ajustes › Exportar): Excel o CSV de un mes, un año o un rango, con hoja de detalle de
  resúmenes. Se descarga desde un link que vence en 1 hora.

## Próximos pasos sugeridos

- Implementar gateways reales (Edge Functions) para scraping y bancos.
- Edición de plantillas recurrentes y categorías propias desde la app.
- Cache offline (React Query persist / SQLite) para uso sin conexión.
