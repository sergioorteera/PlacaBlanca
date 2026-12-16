/**
 * Vista previa de la interfaz sin Tauri: abre la app en Chromium (Playwright) y reemplaza los
 * comandos de Rust por una base SQLite en memoria (el SQLite de Node) con todas las migraciones
 * y datos de ejemplo. Sirve para revisar pantallas y tomar capturas en un PR.
 *
 * Uso:
 *   npm run dev                      (en otra terminal)
 *   node scripts/vista-previa.mjs [carpeta-capturas]
 *
 * No reemplaza las pruebas: la impresión, las copias y las claves aquí son simuladas.
 */
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";

// Playwright puede estar instalado globalmente; require lo encuentra también por NODE_PATH.
const { chromium } = createRequire(import.meta.url)("playwright");

const URL = process.env.URL_APP ?? "http://localhost:5173/";
const salida = process.argv[2] ?? "capturas";
mkdirSync(salida, { recursive: true });

// ---------- Base en memoria ----------
const base = new DatabaseSync(":memory:");
base.exec("PRAGMA foreign_keys = ON");
let sesion = null;
base.function("usuario_sesion", { deterministic: false }, () => sesion?.usuario_id ?? null);
base.function("rol_sesion", { deterministic: false }, () => sesion?.rol ?? null);
const carpeta = join(import.meta.dirname, "..", "migrations");
for (const f of readdirSync(carpeta)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  base.exec(readFileSync(join(carpeta, f), "utf8"));
}

const ahora = () => new Date().toISOString();
const usuarios = {
  admin: {
    usuario_id: "01a27700-0000-7000-8000-000000000001",
    nombre: "Marta Gómez",
    usuario: "admin",
    rol: "admin",
  },
  caja: {
    usuario_id: "01a27700-0000-7000-8000-000000000002",
    nombre: "Julián Ríos",
    usuario: "caja",
    rol: "cajero",
  },
};
for (const u of Object.values(usuarios)) {
  base
    .prepare(
      "INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES (?, ?, ?, 'x', ?, ?)",
    )
    .run(u.usuario_id, u.nombre, u.usuario, u.rol, ahora());
}
base.exec(`UPDATE parqueadero SET nombre = 'Parqueadero El Centro', nit = '900123456-7',
  direccion = 'Calle 10 # 5-23, Bogotá', telefono = '3001234567', asistente_completado = 1`);
base.exec(`INSERT INTO tarifas (id, tipo_vehiculo_id, modalidad, valor_hora, minutos_fraccion, valor_fraccion, vigente_desde)
  SELECT '01a27700-0000-7000-8000-00000000010' || rowid, id, 'hora_fraccion',
    CASE nombre WHEN 'Carro' THEN 4000 WHEN 'Moto' THEN 2000 ELSE 1000 END, 15,
    CASE nombre WHEN 'Carro' THEN 1000 WHEN 'Moto' THEN 500 ELSE 300 END, '2026-01-01T00:00:00.000Z'
  FROM tipos_vehiculo`);
base.exec(`INSERT INTO planes_mensualidad (id, tipo_vehiculo_id, nombre, dias, valor)
  SELECT '01a27700-0000-7000-8000-00000000020' || rowid, id, 'Mes ' || lower(nombre), 30,
    CASE nombre WHEN 'Carro' THEN 180000 ELSE 70000 END FROM tipos_vehiculo WHERE nombre <> 'Bicicleta'`);
base.exec(
  "UPDATE tipos_vehiculo SET cupos = CASE nombre WHEN 'Carro' THEN 40 WHEN 'Moto' THEN 25 ELSE 0 END",
);

const valor = (v) => (typeof v === "boolean" ? (v ? 1 : 0) : v);
function ejecutar(sql, params = []) {
  const st = base.prepare(sql);
  const p = params.map(valor);
  if (/^\s*(select|with)\b/i.test(sql) || /\breturning\b/i.test(sql))
    return { filas: st.all(...p), cambios: 0 };
  const r = st.run(...p);
  return { filas: [], cambios: Number(r.changes) };
}
function transaccion(sentencias) {
  base.exec("BEGIN IMMEDIATE");
  try {
    const r = sentencias.map((s) => ejecutar(s.sql, s.params));
    base.exec("COMMIT");
    return r;
  } catch (e) {
    base.exec("ROLLBACK");
    throw e;
  }
}

const comandos = {
  consultar: ({ sql, params }) => ejecutar(sql, params).filas,
  transaccion: ({ sentencias }) => transaccion(sentencias),
  transaccion_autorizada: ({ sentencias }) => transaccion(sentencias),
  estado_base: () => ({ ruta: "C:\\PlacaBlanca\\placablanca.db", version_sqlite: "3.46.0", migraciones: [] }),
  hay_usuarios: () => true,
  sesion_actual: () => sesion,
  iniciar_sesion: ({ usuario }) => {
    const u = Object.values(usuarios).find((x) => x.usuario === usuario);
    if (!u) throw "Usuario o clave incorrectos";
    return (sesion = u);
  },
  cerrar_sesion: () => {
    sesion = null;
  },
  imprimir: ({ trabajo }) => trabajo.lineas.length,
  copia_automatica: () => null,
  listar_copias: () => [],
  listar_impresoras: () => ({ usb: [], spooler: ["POS-80"] }),
};

// ---------- Navegador ----------
const navegador = await chromium.launch();
const pagina = await navegador.newPage({
  viewport: { width: Number(process.env.ANCHO ?? 1366), height: Number(process.env.ALTO ?? 768) },
  deviceScaleFactor: 1,
});
pagina.on("pageerror", (e) => console.error("Error en la página:", e.message));
await pagina.exposeFunction("__invocarSimulado", async (cmd, args) => {
  const f = comandos[cmd];
  if (!f) throw new Error(`Comando sin simular: ${cmd}`);
  try {
    return { ok: f(args ?? {}) ?? null };
  } catch (e) {
    return { error: typeof e === "string" ? e : `Error de base de datos: ${e.message}` };
  }
});
await pagina.addInitScript(() => {
  window.isTauri = true;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
    transformCallback: () => 0,
    invoke: async (cmd, args) => {
      const r = await window.__invocarSimulado(cmd, args);
      if ("error" in r) throw r.error;
      return r.ok;
    },
  };
});

const capturar = (nombre) => pagina.screenshot({ path: join(salida, `${nombre}.png`) });
const ir = async (ruta) => {
  await pagina.goto(`${URL}#${ruta}`);
  await pagina.waitForTimeout(500);
};

// Ingreso
await pagina.goto(URL);
await pagina.waitForTimeout(800);
await capturar("01-ingreso");
await pagina.getByLabel("Usuario").fill("admin");
await pagina.getByLabel("Clave").fill("clave");
await pagina.getByRole("button", { name: "Ingresar" }).click();
await pagina.waitForTimeout(800);
await capturar("02-inicio");

// Turno y operación
await ir("/operacion");
await capturar("03-operacion-sin-turno");
const base_ = pagina.getByLabel(/base/i).first();
if (await base_.count()) await base_.fill("100000");
await pagina.getByRole("button", { name: /abrir turno/i }).click();
await pagina.waitForTimeout(600);
for (const placa of ["KLM482", "BTR15F", "HJU903", "XYZ12A", "FDS221"]) {
  await pagina.locator("#placa-entrada").fill(placa);
  await pagina.keyboard.press("Enter");
  await pagina.waitForTimeout(400);
}
// Entradas de hace un rato para que se vea el tiempo.
// Los disparadores protegen la hora de entrada; se quitan un momento solo en esta simulación.
const protegen = base
  .prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'estadias' AND sql LIKE '%UPDATE%'",
  )
  .all();
for (const t of protegen) base.exec(`DROP TRIGGER ${t.name}`);
base.exec(
  "UPDATE estadias SET entrada_en = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || (rowid * 47) || ' minutes')",
);
for (const t of protegen) base.exec(t.sql);
await ir("/");
await ir("/operacion");
await capturar("04-operacion");
await pagina.keyboard.press("F4");
await pagina.keyboard.type("KLM482");
await pagina.keyboard.press("Enter");
await pagina.waitForTimeout(700);
await capturar("05-operacion-salida");

const rutas = process.env.RUTAS?.split(",") ?? [
  "/operacion/turno",
  "/mensualidades",
  "/caja/cierres",
  "/caja/anulaciones",
  "/contabilidad/reportes",
  "/contabilidad/gastos",
  "/configuracion/parqueadero",
  "/configuracion/tipos",
  "/configuracion/tarifas",
  "/configuracion/planes",
  "/configuracion/copias",
  "/configuracion/impresora",
  "/usuarios",
];
let n = 6;
for (const r of rutas) {
  await ir(r);
  await capturar(`${String(n++).padStart(2, "0")}${r.replaceAll("/", "-")}`);
}
await ir("/");
await capturar(`${n++}-inicio-con-datos`);

// F4 desde otra pantalla lleva a la salida con el campo listo.
await pagina.keyboard.press("F4");
await pagina.waitForTimeout(500);
const foco = await pagina.evaluate(() => document.activeElement?.id);
console.log(
  foco === "buscar-salida" ? "F4 desde Inicio: bien" : `F4 desde Inicio: el foco quedó en "${foco}"`,
);

// La vista del cajero: menú corto y su propio turno.
await pagina.getByRole("button", { name: "Cerrar sesión" }).click();
await pagina.waitForTimeout(500);
await pagina.getByLabel("Usuario").fill("caja");
await pagina.getByLabel("Clave").fill("clave");
await pagina.getByRole("button", { name: "Ingresar" }).click();
await pagina.waitForTimeout(800);
await capturar(`${n}-inicio-cajero`);
await navegador.close();
console.log(`Capturas en ${salida}/`);
