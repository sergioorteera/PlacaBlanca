# Arquitectura de PlacaBlanca

Este documento define cómo está organizado el código y las reglas que lo mantienen ordenado a
medida que crece. Las reglas de capas del frontend se verifican automáticamente con ESLint
(`npm run lint`) y en CI: si una capa importa algo que no le corresponde, el PR no pasa.

## Principios

1. **La lógica de negocio es pura y está probada.** Cuánto cobrar, cuánto debe haber en caja y
   cómo se ve un recibo se decide en funciones de TypeScript sin React, sin base y sin Tauri.
   Se prueban con Vitest sin abrir la app.
2. **Las dependencias van en una sola dirección.** La interfaz conoce los datos, los datos
   conocen el núcleo, y el núcleo no conoce a nadie.
3. **La capa nativa es delgada.** Rust solo hace lo que el navegador no puede: base de datos,
   impresión, copias de seguridad y licencia. Cambiar de Tauri a Electron solo reescribe esa capa.
4. **La base hace cumplir sus propias reglas.** Llaves foráneas, índices únicos parciales y
   CHECK protegen los datos aunque haya un error en el código.
5. **Todo cobro es atómico.** Cada operación que escribe varias tablas va en una transacción:
   queda completa o no queda.
6. **Preparado para crecer.** UUID v7, fechas con zona, dinero entero y SQL generado con Kysely
   permiten pasar a PostgreSQL y a varias sedes sin rehacer el modelo.

## Capas

```
┌─────────────────────────────────────────────────────────────┐
│ app/         Arranque, proveedores, marco y enrutador        │
├─────────────────────────────────────────────────────────────┤
│ modulos/     Un directorio por módulo de negocio:            │
│              pantallas, formularios y consultas React Query  │
├──────────────────────────────┬──────────────────────────────┤
│ ui/                          │ data/                        │
│ Componentes visuales         │ repositorios/  operaciones   │
│ reutilizables y estilos      │ base/          Kysely+esquema│
│                              │ plataforma/    puente Tauri  │
├──────────────────────────────┴──────────────────────────────┤
│ core/        Lógica pura: tarifas, caja, impresión, formato  │
╞═════════════════════════════════════════════════════════════╡
│ src-tauri/   Rust: SQLite (consultar, transaccion),          │
│              ESC/POS, copias, licencia                        │
└─────────────────────────────────────────────────────────────┘
```

| Capa                | Puede importar                                       | No puede importar                         |
| ------------------- | ---------------------------------------------------- | ----------------------------------------- |
| `core`              | solo `core` y librerías puras (Zod, uuid)            | React, Tauri, Kysely, cualquier otra capa |
| `data`              | `core`                                               | React, `ui`, `modulos`, `app`             |
| `data/repositorios` | `core`, `data/base`, `data/plataforma`               | `@tauri-apps` directo                     |
| `ui`                | librerías visuales                                   | `data`, `modulos`, `app`, Tauri           |
| `modulos`           | `core`, `ui`, `data/repositorios`, `data/plataforma` | `data/base` (SQL), Tauri, `app`           |
| `app`               | todo                                                 | —                                         |

### Qué va en cada lugar

- **`core/`**: funciones puras con sus tipos. Ejemplos: `calcularCobro(entrada, salida, tarifa)`
  (módulo 3), el arqueo de caja (módulo 5), las plantillas de recibos. Cada función nueva lleva
  pruebas en `tests/`.
- **`data/base/`**: el esquema tipado de Kysely (`esquema.ts`, espejo de `migrations/`) y los
  ayudantes `consultar` y `enTransaccion`.
- **`data/repositorios/`**: una función por operación de negocio (`registrarEntrada`,
  `cobrarSalida`, `guardarImpresora`). Arman el SQL con Kysely, agrupan las escrituras en una
  transacción y dejan rastro en `auditoria` cuando corresponde. Las pantallas nunca escriben SQL.
- **`data/plataforma/`**: el único archivo que llama a Tauri (`invoke`).
- **`ui/`**: componentes de presentación sin estado de negocio (botones, campos, tarjetas, tablas).
- **`modulos/<nombre>/`**: las pantallas del módulo, sus formularios y sus hooks de React Query.
  Cada módulo exporta en `index.ts` sus pantallas (ruta, título, componente); el menú y las rutas
  se generan desde `app/modulos.ts`.

## Cómo agregar un módulo

1. Lógica pura en `src/core/<tema>/` con pruebas en `tests/`.
2. Si cambia la base: migración nueva `migrations/000N_descripcion.sql`, agregarla a
   `MIGRACIONES` en `src-tauri/src/db.rs` y actualizar `src/data/base/esquema.ts`.
3. Operaciones en `src/data/repositorios/<tema>.ts`.
4. Pantallas en `src/modulos/<tema>/` y su `index.ts` con las pantallas.
5. Registrar el módulo en `src/app/modulos.ts`.

## Backend nativo (Rust)

```
src-tauri/src/
  lib.rs                  comandos expuestos a la interfaz y arranque
  db.rs                   apertura, pragmas, migraciones, consultar y transaccion
  error.rs                errores con mensajes en español
  impresion/escpos.rs     líneas -> bytes ESC/POS (páginas de códigos PC850 y 1252)
  impresion/transporte.rs USB (usbprint), red 9100, cola RAW de Windows, archivo
```

Comandos: `consultar`, `transaccion`, `estado_base`, `imprimir`, `listar_impresoras`. Un comando
nuevo solo se agrega cuando algo no se puede hacer desde TypeScript.

**Concurrencia:** una sola conexión protegida por un `Mutex`. Un parqueadero tiene una o dos
cajas por equipo, así que no hace falta un pool; WAL permite leer mientras se escribe.

## Sesión y permisos

- La sesión vive en Rust (`src-tauri/src/sesion.rs`). Las claves se protegen con Argon2 y el
  hash nunca sale de la capa nativa: `consultar` quita la columna `hash_clave` de cualquier resultado.
- Los permisos se revisan en tres lugares:
  1. **Interfaz**: el menú y las rutas solo muestran lo que el rol puede usar (`permiso` en cada pantalla).
  2. **Repositorios**: cada operación llama a `exigir(sesion, accion)` de `core/permisos.ts`.
  3. **Rust**: `consultar` y `transaccion` exigen sesión, y cada sentencia pasa por el
     autorizador de SQLite (`src-tauri/src/permisos.rs`), que ve la tabla y la columna reales
     aunque el SQL use alias, vistas o `main.tabla`. Las tablas de configuración son solo del
     administrador, `usuarios` solo cambia por sus comandos, la auditoría solo crece y queda a
     nombre de quien tiene la sesión, no se permite `DELETE` (nada se borra) ni PRAGMA, DDL o
     ATTACH, y `consultar` es solo de lectura. El hash de las claves siempre sale en NULL.
  4. **Base de datos**: disparadores (migración 0004) que la base hace cumplir sin importar de
     dónde venga el SQL. Rust registra las funciones `usuario_sesion()` y `rol_sesion()` con
     quien hace cada transacción; con ellas la base exige que turnos, entradas, salidas y pagos
     queden a nombre de ese usuario y dentro de su turno abierto, que una estadía cobrada o un
     pago no se modifiquen (solo se anulan) y que solo el administrador anule.
- Toda acción sensible (inicio de sesión, fallido o no, usuarios, tarifas, configuración) queda en `auditoria`.
- La sesión se cierra sola tras los minutos sin uso configurados en el parqueadero.

## Base de datos

- Migraciones numeradas en `migrations/`, embebidas en el ejecutable, aplicadas al abrir y
  registradas en `schema_migraciones`. Una migración publicada no se edita nunca.
- Nada se borra: lo anulado cambia de estado y queda en `anulaciones` y `auditoria`.
- Los consecutivos (tiquetes T, recibos R, cierres C) se toman con `INSERT ... SELECT` desde
  `consecutivos` y se avanzan en la misma transacción `BEGIN IMMEDIATE`: nunca se repiten ni se saltan.
- El cálculo de reportes sale de `pagos` y `gastos` mediante vistas, para que nunca haya dos
  versiones de la misma cifra.

## Cobro

`core/operacion/cobro.ts` es una función pura: `calcularCobro({ entrada, salida, tarifa, mensualidadVigente })`.
Aplica en orden mensualidad, gracia, modalidad (minuto, hora y fracción o plena), franja
nocturna (como máximo el valor nocturno por noche, solo si favorece al cliente), tope por cada
bloque de 24 horas, cobro mínimo y redondeo hacia arriba. Devuelve el total y un detalle por
líneas que se guarda en `estadias.detalle_cobro` y se imprime en el recibo. La tarifa que se
aplica es la vigente cuando el vehículo entró.

## Mensualidades

Una mensualidad cubre desde las 00:00 del día de inicio hasta las 00:00 del día siguiente al
último (`core/mensualidades/vigencia.ts`). Renovar antes de que venza encadena el periodo al
final del vigente, así no se pierden días. La base exige que la suscripción tenga el valor y
los días de su plan, que el plan sea del tipo del vehículo, que no se cruce con otra del mismo
vehículo y que su pago sea uno solo y por su valor. Al registrar la entrada o la salida de una
placa con mensualidad vigente no se cobra.

## Caja

- **Movimientos**: retiros (a caja fuerte) e ingresos (sencillo) quedan en `movimientos_caja`
  dentro del turno abierto de quien los registra, con motivo, y no se modifican.
- **Cierre ciego**: quien no tiene el permiso `ver_contabilidad` (el cajero) cierra contando el
  efectivo sin ver cuánto debería haber; ni la pantalla ni el cierre impreso muestran el
  recaudo ni la diferencia. El esperado (base + pagos en efectivo no anulados + ingresos -
  retiros) lo verifica la base al cerrar, y el administrador revisa la diferencia en
  Caja, Cierres de caja, donde también puede cerrar el turno de otro cajero.
- **Arqueo**: el conteo opcional por denominación (`core/caja/arqueo.ts`) se guarda en
  `turnos.arqueo` y debe sumar exactamente lo contado.
- **Anulaciones**: cualquier operador puede pedir anular un recibo, un tiquete o una
  mensualidad, pero lo autoriza un administrador con su usuario y clave en el momento. El
  comando nativo `transaccion_autorizada` verifica esa clave en Rust (queda en `auditoria`
  como `autorizar` o `autorizacion_fallida`) y ejecuta la transacción con el administrador
  como usuario de la base; el registro en `anulaciones` guarda quién autorizó y quién pidió.
  Esa clave solo sirve para anular: el autorizador nativo (`Modo::Anulacion`) solo deja
  cambiar el estado de pagos, estadías y mensualidades y agregar anulaciones y auditoría.
  Anular un recibo de salida anula también la estadía, y lo anulado deja de contar en la caja.
  Un recibo de un turno ya cerrado no se anula (su caja ya cuadró): la devolución se registra
  como un retiro del turno actual.

## Contabilidad y reportes

- **Gastos**: se anulan, no se borran. Uno pagado con el efectivo del cajón lo registra el
  cajero en Turno y cierre: lleva el turno y resta del efectivo esperado (la base lo verifica al
  cerrar). Los demás (banco, Nequi, caja fuerte) los registra el administrador con la fecha en
  que se pagaron. Las categorías se desactivan, no se borran.
- **Una sola fuente**: los reportes salen de las vistas `v_ingresos` (pagos válidos) y
  `v_egresos` (gastos válidos). La base agrupa por día y dimensión y
  `core/contabilidad/reporte.ts` arma los desgloses; la pantalla y el Excel usan el mismo objeto.
- **Excel**: `core/exportar/xlsx.ts` escribe el .xlsx (Office Open XML comprimido con `fflate`).
  No se usa SheetJS porque ya no publica en npm y la versión que queda allí tiene
  vulnerabilidades sin corregir. Los textos van como texto (nunca como fórmula), los pesos como
  números con formato y las fechas como fechas de Excel. Rust guarda el archivo en
  Descargas\PlacaBlanca sin sobrescribir (`exportar.rs`) y solo abre archivos de esa carpeta.

## Copias de seguridad

- `src-tauri/src/copias.rs` copia la base con la API de copia en línea de SQLite (no detiene la
  operación), la deja en modo de un solo archivo, la verifica (`quick_check` y migraciones
  conocidas) y solo entonces le pone su nombre final. Quedan en `%APPDATA%\co.placablanca.app\copias`.
- La copia del día se pide al iniciar sesión y al cerrar un turno; Rust no hace nada si la
  última tiene menos de 20 horas. Se conservan las 30 más recientes.
- El administrador puede elegir una carpeta adicional (USB o carpeta sincronizada con la nube):
  cada copia se deja también ahí. Si no está disponible, la copia local igual queda.
- Restaurar exige administrador, rechaza archivos que no sean copias de PlacaBlanca o que sean de
  una versión más nueva, guarda antes una copia "antes-de-restaurar", aplica las migraciones que
  le falten a la copia y cierra la sesión.

## Asistente de primer uso

- La primera vez que un administrador entra (`parqueadero.asistente_completado = 0`),
  `src/app/Acceso.tsx` muestra `modulos/acceso/AsistenteInicial` en lugar de la aplicación:
  datos del parqueadero, tipos de vehículo con cupos y tarifa por hora/fracción, y un resumen
  de lo que sigue.
- `completarAsistente` guarda todo en una sola transacción (si algo falla no queda nada a
  medias). "Configurar después" solo marca el asistente como hecho.
- Las bases que ya tenían usuarios al llegar la migración `0009_asistente` lo dan por hecho,
  para no mostrarlo a parqueaderos que ya estaban funcionando.

## Validaciones

- `core/validacion/colombia.ts`: tipos de documento de la DIAN (CC, CE, NIT, PA, PPT, TI),
  NIT con dígito de verificación (módulo 11), teléfonos de 10 dígitos (celular por 3, fijo por 60) y nombres de personas. `core/operacion/placas.ts`: formatos de placa del Ministerio de
  Transporte; un tipo de vehículo llamado carro o moto exige su formato.
- Las reglas viven en los esquemas de Zod y los repositorios las vuelven a aplicar, así que una
  pantalla no puede saltárselas.
- `ui/entradas.tsx`: los campos de dinero (`EntradaPesos`, $ 1.500 COP) y de enteros son de
  texto, solo aceptan dígitos y no dejan pasar del máximo. Documento y teléfono filtran lo que no
  cabe. Todo campo de texto tiene `maxLength` igual al máximo del esquema.
- `ui/campo.tsx`: todo campo da retroalimentación mientras se escribe. `Campo` (con etiqueta) y
  los campos sueltos (buscadores, filtros) muestran el contador de caracteres, avisan al llegar
  al máximo o al pegar de más, al escribir letras en un campo de números o pasar el valor
  máximo, cuando el teléfono o el documento no sirven, y cuando una fecha u hora está incompleta
  o fuera de rango. ESLint no deja usar `<input>` ni `<textarea>` directos en módulos: hay que
  usar `Entrada`, `EntradaPesos`, `EntradaEntero`, `EntradaFecha`, `EntradaHora`,
  `EntradaTelefono` o `EntradaDocumento`.
- Los formularios validan al primer intento de guardar y, desde ahí, vuelven a validar con cada
  cambio (`erroresDe`): el error rojo se quita apenas se corrige.

## Escalabilidad

| Necesidad futura                | Cómo la soporta el diseño                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| Más módulos y pantallas         | Registro de módulos, capas verificadas por ESLint                                          |
| Más reglas de cobro             | Funciones puras en `core` con pruebas de cientos de casos                                  |
| Varias cajas en red local       | La capa `data` se puede apuntar a un servidor sin tocar pantallas                          |
| Varias sedes                    | UUID v7, fechas con zona y Kysely permiten un PostgreSQL central con SQLite local por sede |
| Otra plataforma (Electron, web) | Solo cambia `data/plataforma` y `src-tauri`                                                |

## Usabilidad

- Pensada para cajero con teclado y lector de código de barras: placa y escaneo como entrada
  principal (módulo 3), atajos de teclado y foco automático.
- Textos en español claro, errores explicados con lo que el usuario debe hacer.
- Funciona sin internet; la impresión no pasa por el diálogo de Windows.
- Pantallas mínimas de 1024×640 para equipos modestos.
- F2 (entrada) y F4 (salida) funcionan desde cualquier pantalla: el marco lleva a Entradas y
  salidas y deja el cursor en el campo (`modulos/operacion/foco.ts`).

## Diseño de la interfaz

Los colores y las fuentes viven en `src/ui/estilos.css` (tokens de Tailwind). Las pantallas usan
los componentes de `src/ui/componentes.tsx` y no inventan estilos propios.

- **Asfalto y concreto**: grises fríos para la estructura (menú, fondos, bordes). Los tonos
  `slate` de Tailwind están redefinidos con esa paleta.
- **Amarillo placa** (`placa`): solo para placas y para el foco del teclado. Toda placa se
  muestra con el componente `Placa`; el campo de placa de la entrada es una placa amarilla.
- **Fuentes incluidas en la app** (funciona sin internet): Public Sans para el texto y Barlow
  Condensed (`font-placa`) para placas, totales y la hora.
- Las pantallas van centradas con un ancho máximo según lo que muestran (formularios más
  angostos, tablas más anchas).
- **Guías de uso** (`src/ui/guias.tsx`): cada pantalla dice para qué sirve con la `descripcion`
  del `Encabezado` y explica cómo se usa con `Guia`; los campos poco obvios llevan `ayuda` en
  `Campo`; las tablas vacías usan `FilaVacia` para decir qué hacer. Las guías se ocultan con el
  interruptor del menú (la preferencia queda en el equipo). Toda pantalla nueva debe traer las
  suyas.
- La jerarquía de bordes redondeados dice qué es cada cosa: placas 5 px, campos y botones 6–8 px,
  paneles 10 px, ventanas 12 px.

Para revisar la interfaz sin Tauri (por ejemplo en un PR), `npm run vista-previa` abre la app en
Chromium con una base SQLite en memoria y datos de ejemplo, recorre las pantallas y guarda
capturas en `capturas/`. Necesita `npm run dev` corriendo y Playwright instalado.

## Calidad

| Comando                                           | Qué revisa                                               |
| ------------------------------------------------- | -------------------------------------------------------- |
| `npm run lint`                                    | Reglas de capas y buenas prácticas de React y TypeScript |
| `npm run formato:revisar`                         | Formato con Prettier                                     |
| `npm run typecheck`                               | Tipos de TypeScript en modo estricto                     |
| `npm test`                                        | Núcleo, esquema de la base y consultas de Kysely         |
| `cargo fmt --check`, `cargo clippy`, `cargo test` | Capa nativa                                              |

Todo corre en CI en cada PR, y el instalador de Windows se construye en el mismo flujo.
