# PlacaBlanca

Sistema de gestión de un parqueadero en la ciudad de Popayán. Aplicación de escritorio para
Windows que funciona completa sin internet.

- **Tauri 2 + React + TypeScript**: interfaz y toda la lógica de negocio en TypeScript.
- **SQLite** en un solo archivo dentro de la carpeta de datos del usuario de Windows
  (`%APPDATA%\co.placablanca.app\placablanca.db`), con modo WAL y llaves foráneas activas.
- **ESC/POS** directo a la impresora térmica de 80 mm o 58 mm, sin el diálogo de impresión de Windows.

El uso del programa, paso a paso, está en el [manual](docs/MANUAL.md).

## Estructura

```
src/app/        arranque, marco de la ventana y enrutador
src/modulos/    un directorio por módulo de negocio (pantallas y consultas)
src/ui/         componentes visuales reutilizables y estilos
src/data/       repositorios, esquema tipado con Kysely y puente con la capa nativa
src/core/       lógica pura en TypeScript: impresión, dinero, fechas (luego tarifas y caja)
src-tauri/      capa nativa en Rust: base, impresión (luego copias y licencia)
migrations/     archivos .sql numerados
tests/          pruebas con Vitest
docs/           arquitectura y decisiones
```

Las capas y sus reglas están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md). ESLint las hace
cumplir: `npm run lint`.

### Cómo fluye un dato

Las pantallas llaman a `core`, que decide qué hacer, y `data` arma el SQL con Kysely y se lo
pasa a Rust. Rust expone solo estos comandos:

| Comando                   | Qué hace                                                                   |
| ------------------------- | -------------------------------------------------------------------------- |
| `consultar(sql, params)`  | Ejecuta una consulta y devuelve las filas.                                 |
| `transaccion(sentencias)` | Ejecuta varias sentencias en una sola transacción: quedan todas o ninguna. |
| `estado_base()`           | Ruta del archivo, versión de SQLite y migraciones aplicadas.               |
| `imprimir(trabajo)`       | Traduce una lista de líneas a ESC/POS y la envía a la impresora.           |
| `listar_impresoras()`     | Impresoras USB (`usbprint`) y colas de Windows disponibles.                |

### Migraciones

Están en `migrations/` y quedan embebidas en el ejecutable (`src-tauri/src/db.rs`). Se aplican
solas al abrir la app y se registran en `schema_migraciones`. **Nunca se edita una migración
publicada**: cada cambio va en un archivo nuevo con el siguiente número, y se agrega a la lista
`MIGRACIONES`.

Convenciones del esquema: llaves UUID v7 en texto, dinero en pesos enteros, fechas ISO 8601 con
zona y nada se borra (lo anulado cambia de estado).

### Impresión

Los documentos se arman en TypeScript (`src/core/impresion/`) como una lista de líneas: texto
(con negrita, tamaño y alineación), código de barras CODE128, QR, avance y corte. Rust solo los
convierte a bytes (`src-tauri/src/impresion/escpos.rs`). Cambiar el diseño de un recibo no toca Rust.

Conexiones soportadas:

1. **USB directo** por el controlador `usbprint` de Windows (principal).
2. **Red**, puerto 9100, para impresoras Ethernet o Wi-Fi.
3. **Cola de Windows en modo RAW**, para impresoras que solo funcionan con su driver.
4. **Archivo**, para soporte técnico o cuando no hay impresora.

La página de códigos (PC850 o Windows-1252) y su número son configurables porque cada marca los
numera distinto. La pantalla **Impresora** imprime una hoja de prueba para verificar en sitio
tildes, eñes, ancho, código de barras, QR y corte.

### Probar sin impresora

`npm run impresora-simulada` levanta una impresora térmica falsa en `127.0.0.1:9100`. Interpreta
los comandos ESC/POS y muestra en la consola cómo saldría el papel (tildes, ancho, código de
barras, QR y corte), y guarda cada impresión en `impresiones-simuladas/`. En la app: **Impresora →
Red (Ethernet o Wi-Fi) → `127.0.0.1:9100` → Guardar e imprimir prueba**. Avisa si un renglón
supera el ancho del papel.

## Desarrollo

Requisitos: Node 22, Rust estable y los [requisitos de Tauri](https://v2.tauri.app/start/prerequisites/)
(en Windows: Microsoft C++ Build Tools y WebView2).

```bash
npm install
npm run tauri dev      # abre la app de escritorio con recarga en caliente
npm test               # pruebas de TypeScript (incluye el esquema con SQLite)
npm run lint           # reglas de capas y calidad
npm run formato        # aplica el formato con Prettier
cd src-tauri && cargo test   # pruebas de Rust
npm run tauri build    # instalador (.exe y .msi) en src-tauri/target/release/bundle/
```

`npm run dev` abre solo la interfaz en el navegador; ahí la base y la impresora no están disponibles.

## Integración continua

Cada PR corre las pruebas de TypeScript y Rust en Linux, y en Windows corre `cargo test` y
construye el instalador. El instalador queda como artefacto descargable del flujo
(**PlacaBlanca-instalador-windows**).

## Plan de módulos

1. **Base del proyecto** (este): repositorio, Tauri + React + TypeScript, SQLite con migraciones,
   capa nativa (base, impresión), pruebas con Vitest e instalador de Windows.
2. Configuración y usuarios.
3. Entradas y salidas (primer entregable).
4. Mensualidades.
5. Caja completa.
6. Contabilidad y reportes.
7. Producto vendible: copias de seguridad, licencia, actualizaciones, asistente de instalación.
