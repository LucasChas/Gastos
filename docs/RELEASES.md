# Plan de releases — Gastos del Hogar

El MVP (cargar gastos, resumen mensual, comparativas, vencimientos con aviso,
hogar compartido) está en producción familiar. Este plan ordena lo que falta.

## Cómo trabajamos cada release

Cuando el dueño del proyecto dice **"aplicá release N"**:

1. **Antes de programar**, se publica un *artifact* de la release con:
   alcance, maqueta de las pantallas nuevas, flujo, cambios en la base de
   datos, riesgos, y **las decisiones e información pendientes** (cada una con
   opciones y una recomendación).
2. El dueño responde las decisiones. Sin respuesta, no se programa ese ítem.
3. Se desarrolla en una rama `release-N`, con tests, lint y prueba en la
   versión web; se abre un PR hacia `develop`.
4. Se prueba en `develop` de forma local (`npx expo start`, Expo Go).
5. Se entrega con un PR de `develop` a `main` (producción). Al mergearlo,
   GitHub Actions publica solo la actualización en el canal `production`. Si la
   release toca algo nativo, además hace falta **APK nuevo** desde `main`
   (`npx eas-cli@latest build -p android --profile production`). Siempre se
   aclara cuál de los dos aplica.

Prioridades: **P1** necesario para el uso diario · **P2** automatiza o suma
valor · **P3** calidad y mantenimiento. Esfuerzo: **S** chico · **M** mediano · **L** grande.

---

## Release 1 — Cerrar el MVP y completar el uso diario

Objetivo: que la familia use la app todos los días sin trabas y que podamos
enterarnos de los errores. Sin dependencias externas nuevas salvo Sentry.

| # | Ítem | Prio | Esf. |
|---|------|------|------|
| 1.1 | Cierre del MVP: último APK con actualizaciones automáticas, SMTP funcionando, plantillas de mail cargadas y prueba en celular real (avisos, teclado, barra inferior, recuperación de contraseña) | P1 | S |
| 1.2 | Editar, archivar y borrar categorías propias y medios de pago (incluye cambiar el día de vencimiento de una tarjeta) | P1 | M |
| 1.3 | Pantalla de gastos fijos: ver, editar monto estimado, pausar o dar de baja; frecuencia no mensual | P1 | M |
| 1.4 | Buscar y filtrar gastos (texto, categoría, medio de pago, estado) | P1 | S |
| 1.5 | Miembros del hogar: ver quién está, salir del hogar, regenerar código de invitación | P1 | S |
| 1.6 | Cuenta: cambiar contraseña y borrar cuenta | P1 | S |
| 1.7 | Ícono y pantalla de inicio propios | P1 | S |
| 1.8 | Reporte de errores de los celulares (Sentry) | P3 | S |
| 1.9 | GitHub Actions: tipos, lint y tests en cada PR | P3 | S |

**Decisiones e información que hacen falta**

- 1.1 — ¿SMTP con Gmail (contraseña de aplicación) o con un servicio como Resend? Resultado de la prueba en el celular.
- 1.2 — Si una categoría o medio de pago ya tiene gastos: ¿se **archiva** (no aparece para gastos nuevos, el historial queda igual) o se **reasignan** sus gastos a otra? ¿Se pueden ocultar las categorías base del sistema? ¿Cualquier miembro puede editar o sólo quien creó el hogar?
- 1.3 — En Argentina luz, agua, gas y ABL suelen ser **bimestrales**: ¿agregamos frecuencias bimestral, trimestral y anual? Al cambiar el monto estimado, ¿se actualiza también el gasto ya pre-cargado del mes en curso?
- 1.4 — ¿La búsqueda es dentro del mes elegido o en todo el historial?
- 1.5 — Permisos: ¿un miembro puede borrar gastos que cargó otro? ¿Una persona puede pertenecer a más de un hogar? ¿Quién puede sacar a un miembro?
- 1.6 — Si se borra la cuenta de quien creó el hogar, ¿qué pasa con el hogar y sus gastos?
- 1.7 — ¿Tenés logo o colores propios, o lo diseño yo? Nombre definitivo de la app.
- 1.8 — Crear cuenta gratis en sentry.io y pasar el DSN. Confirmar que se envían sólo errores técnicos, nunca datos de gastos.
- 1.9 — ¿Protegemos `develop` para que sólo entren cambios por PR con los chequeos en verde?

Entrega: **APK nuevo** (Sentry es nativo); el resto también llega por EAS Update.

**Decisiones tomadas (2/12/2026)** — diseño previo: https://claude.ai/artifact/T47T455ctEh7Z28uwWCwAa

- 1.2 — Categorías y medios de pago con gastos se **archivan**: el historial queda. Las categorías base **no** se ocultan ni se editan, pero aceptan subcategorías propias. **Cualquier miembro** puede editar.
- 1.3 — Sin frecuencias nuevas: sólo mensual. Los gastos bimestrales se cargan a mano cuando llegan.
- 1.4 — Busca en el **mes elegido** y, opcionalmente, en **todo el historial**.
- 1.5 — Cualquier miembro puede borrar gastos de otro; queda registrado **"eliminado por"** y cuándo. No se contempla expulsar miembros.
- 1.6 — Al borrar una cuenta, el hogar y sus gastos **quedan para los demás miembros**; si era el **único** miembro, se borra todo.
- 1.7 — Pidió ideas de nombre, logo y colores (opciones en el artifact).
- 1.9 — **No** se protege `develop`; **sí** `main` (rama productiva): PR obligatorio y chequeos en verde.

**Respuestas finales:** recomendaciones aceptadas (nombre elegido por cada miembro con el e-mail de respaldo; eliminados restaurables sin límite; un hogar por persona; el monto estimado vale desde el mes siguiente; se entrega sin Sentry hasta tener el DSN). Marca: **Cuentas Claras**, paleta **Índigo**. Pedido extra: buscador con filtros por categoría/subcategoría, pagados/pendientes y medio de pago.

**Entregado en la rama `release-1`:** 1.2, 1.3, 1.4, 1.5, 1.6, 1.7 y 1.9. Migración `20261202000000_release_1.sql` ya aplicada en Supabase.
**Queda abierto:** 1.1 (SMTP y prueba en celular, del lado del dueño). Proteger `main` en GitHub lo hace el dueño.

**Cierre (5/12/2026):** 1.8 Sentry **sale de R1**: se suma en el próximo APK que haga falta, cuando haya DSN. El APK de R1 ya incluye los módulos nativos de Release 2 (cámara/galería `expo-image-picker`, selector de archivos `expo-document-picker`, `expo-file-system`) para que R2 llegue por EAS Update sin reinstalar.

---

## Release 2 — Comprobantes e importación desde PDF

Objetivo: dejar de tipear montos de tarjetas y servicios. Depende de Release 1
(categorías y medios de pago editables).

| # | Ítem | Prio | Esf. |
|---|------|------|------|
| 2.1 | Adjuntar foto o PDF de la factura a un gasto (Supabase Storage) | P1 | M |
| 2.2 | Pantalla "Importar" y parser del resumen de **Tarjeta Naranja** | P2 | L |
| 2.3 | Lectores de facturas: luz **EPEC**, **Personal**, **Starlink** y agua | P2 | M |
| 2.4 | Pre-carga de gastos fijos desde el servidor el día 1 (Edge Function + cron) | P2 | S |
| 2.5 | Datos ficticios de varios meses en la base **local** para probar buscadores, estadísticas y rendimiento | P3 | S |

**Decisiones e información que hacen falta**

- 2.1 — ¿Todo el hogar ve los comprobantes? Tamaño máximo por archivo (propuesta: 10 MB). ¿Cámara, galería y archivos, o sólo algunos?
- 2.2 — **2 o 3 resúmenes PDF reales** de meses distintos (tapando nombre, dirección y número completo de tarjeta; sin tocar montos ni fechas). Decisión clave: ¿se importa **sólo el total del resumen** como un gasto, o **cada consumo** (con cuotas) por separado? ¿El PDF tiene contraseña?
- 2.3 — Proveedor de luz (Edenor, Edesur, EPEC…) y **2 o 3 facturas PDF**.
- 2.4 — Hora de la pre-carga (propuesta: día 1 a las 6:00 de Argentina).
- 2.5 — Cuántos meses y cuántos gastos por mes (propuesta: 18 meses, ~40 gastos por mes, con inflación simulada). Sólo en la base local.

Diseño previo (5/12/2026): https://claude.ai/artifact/SMNmqNsqXr5WUZ4YduAAh9 — decisiones D1 a D11.

**Decisiones tomadas (5/12/2026):** D1 A (todo el hogar ve los comprobantes), D2 A (10 MB, fotos achicadas), D3 A (el comprobante sigue al gasto eliminado/restaurado), D4 B (cada consumo del resumen Naranja; reemplazada el 12/12 por E1–E4, ver abajo), D5 A (sólo la cuota del mes), D6 A (repetidos detectados y destildados), D7–D11 recomendadas (total + 1.er vencimiento + período; completa el gasto fijo pre-cargado; día 1 a las 6:00; 18 meses ficticios; dos usuarios de prueba).

**Proveedores:** Naranja, luz **EPEC**, **Personal** (telefonía), **Starlink** (monto variable) y agua (llega por mail) se importan desde su PDF. Colegios: carga manual. Todo se paga por transferencia, pero el medio de pago se elige **al marcar pagado**. Los PDF llegan por el chat y nunca entran al repositorio.

**Detalles de los lectores (6/12/2026):** las cuotas de Plan Z de compras anteriores ("ZETA NOV/26 2/3") quedan destildadas porque esas compras ya entran completas en su resumen. Los consumos en dólares se pasan a pesos con la cotización del resumen y quedan como **estimados** (el monto puede cambiar al pagar). Personal carga lo del mes, no el saldo anterior. Starlink se debita por Mercado Pago, pero el medio se indica al pagar. En los resúmenes de tarjeta no se adjunta el PDF a cada consumo (serían decenas de copias); en las facturas sí.

**Cambio del resumen Naranja (12/12/2026, reemplaza D4 B):** el resumen ya no se carga como un gasto por consumo. Diseño: https://claude.ai/artifact/SZMEiaANGrDfzWKjwEPJuv. Decisiones: **E1 A** (todo el gasto en Tarjetas de Crédito), **E2 A** (los dólares se suman a la cotización del resumen y el gasto queda estimado), **E3 A** (al importar, propone quitar las compras cargadas a mano con la tarjeta: mismo monto, fecha ±3 días; el usuario confirma y van a Eliminados), **E4 B** (al importar se elige cuánto se paga: total, Plan Z en 3, Plan Z en 2, pago mínimo u otro monto). Los consumos quedan como detalle de sólo lectura en la tabla nueva `expense_items` (migración `20261206000000`), con el PDF adjunto al gasto. Reimportar el mismo resumen actualiza el gasto y reemplaza el detalle.

Entrega: **EAS Update** (los módulos nativos ya van en el APK de Release 1). Al pasar a `main`: migraciones `20261205000000`, `20261205000100` y `20261206000000` en producción y desplegar la Edge Function `pdf-text`, antes de publicar el código.

---

## Release 3 — Control del presupuesto y análisis

Objetivo: pasar de "cuánto gastamos" a "dónde y cuánto deberíamos gastar".

| # | Ítem | Prio | Esf. |
|---|------|------|------|
| 3.1 | Presupuestos por categoría con aviso al 80 % y al 100 % | P2 | M |
| 3.2 | Estadísticas: vista anual, mismo mes del año anterior, gasto por miembro | P2 | M |
| 3.3 | Exportar a Excel / CSV | P2 | S |

**Decisiones e información que hacen falta**

- 3.1 — ¿Presupuesto por categoría, total del mes, o ambos? ¿Monto fijo o que se ajuste por inflación? ¿El aviso llega a todos los miembros?
- 3.2 — Con inflación alta, comparar montos nominales engaña: ¿mostramos también valores **ajustados por IPC** (INDEC)? ¿Qué preguntas querés poder responder con las estadísticas?
- 3.3 — ¿Excel, CSV o PDF? ¿Por mes, por año o por rango? ¿Qué columnas?

Diseño previo (14/12/2026): https://claude.ai/artifact/SoiFQJpRkVfv7XqxjsR1tx — decisiones P1–P6, E1–E3 y X1–X4.

**Decisiones tomadas (15/12/2026, todas las recomendadas):**

- **3.1 Presupuestos:** P1 C (por categoría y un total del mes opcional), P2 A (monto fijo, con sugerencia = promedio de los últimos 3 meses), P3 A (cuentan pagados y pendientes, también los estimados), P4 A (aviso en la app para todos y notificación local en el celular de quien carga el gasto que cruza el 80 % o el 100 %; cada aviso una sola vez por mes), P5 A (las compras con tarjeta siguen en Tarjetas), P6 A (cualquier miembro edita). Un cambio rige desde el mes en curso; los meses anteriores conservan su presupuesto. Tablas `budgets` (versionada por mes) y `budget_alerts` + RPC `claim_budget_alert`.
- **3.2 Estadísticas:** E1 B (interruptor "En pesos de hoy" con el IPC nacional del INDEC, serie `148.3_INIVELNAL_DICI_M_26` de la API pública de datos.gob.ar; se baja desde la app y se guarda en memoria 12 h, sin tabla nueva; si falla se muestran montos nominales con aviso), E2 A (por miembro = quién cargó el gasto; los automáticos aparte), E3 a–c (año vs. año anterior en los mismos meses, categorías que crecieron más que la inflación, mismo mes del año anterior).
- **3.3 Exportar:** X1 B (Excel, con CSV como alternativa), X2 C (un mes, un año o un rango), X3 A (hoja aparte con el detalle de los resúmenes), X4 B (link de descarga que se abre en el navegador y vence en 1 hora; bucket privado `exports`, los archivos de más de 1 hora se borran en la siguiente exportación).

Entrega: **EAS Update** (sin dependencias nativas nuevas; `fflate` es JavaScript puro). Al pasar a `main`: migración `20261215000000` en producción antes de publicar el código.

---

## Release 4 — Automatización por mail y uso sin conexión

| # | Ítem | Prio | Esf. |
|---|------|------|------|
| 4.1 | Casilla de reenvío: las facturas que llegan por mail se cargan solas | P2 | L |
| 4.2 | Uso sin conexión con sincronización posterior | P3 | L |

**Decisiones e información que hacen falta**

- 4.1 — Qué proveedores mandan la factura por mail y desde qué dirección. ¿Tenés dominio propio para la casilla (ej. `facturas@tudominio.com`)? Elegir servicio de correo entrante (algunos tienen costo mensual).
- 4.2 — Si dos personas editan el mismo gasto sin conexión, ¿gana el último cambio? ¿Cuántos meses de historial se guardan en el teléfono?

Entrega: APK nuevo (almacenamiento local).

---

## Release 5 — Publicación y calidad

| # | Ítem | Prio | Esf. |
|---|------|------|------|
| 5.1 | Publicar en Google Play (prueba interna o pública) | P3 | M |
| 5.2 | Tests de pantallas (interfaz) | P3 | M |
| 5.3 | Versión para iPhone (si hace falta) | P3 | M |

**Decisiones e información que hacen falta**

- 5.1 — Cuenta de Google Play Console (USD 25, pago único). ¿Prueba interna (sólo invitados) o pública? Texto, capturas y política de privacidad (las redacto yo).
- 5.3 — ¿Alguien de la familia usa iPhone? Requiere Apple Developer (USD 99 por año).

---

## Estado

| Release | Estado |
|---------|--------|
| MVP | Entregado |
| Release 1 | En producción (5/12/2026, actualización publicada). Falta instalar el APK nuevo en los celulares. 1.8 pasa a más adelante |
| Release 2 | En producción (14/12/2026): migraciones aplicadas, Edge Function `pdf-text` desplegada y actualización publicada |
| Release 3 | Lista para probar en `develop` (PR desde `release-3`): 3.1 presupuestos, 3.2 estadísticas anuales con IPC y 3.3 exportar. Falta migración `20261215000000` en producción al pasar a `main` |
| Release 4 | Pendiente |
| Release 5 | Pendiente |
