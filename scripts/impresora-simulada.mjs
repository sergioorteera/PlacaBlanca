#!/usr/bin/env node
/**
 * Impresora térmica simulada para desarrollo, sin hardware.
 *
 * Escucha en el puerto 9100 como una impresora de red, interpreta los comandos ESC/POS
 * que envía PlacaBlanca y muestra en la consola cómo saldría el papel. Cada impresión
 * también se guarda en impresiones-simuladas/ como .txt (vista) y .bin (bytes exactos).
 *
 * Uso:  npm run impresora-simulada      (opcional: --puerto 9100 --ancho 48)
 * En la app: Impresora > Red > 127.0.0.1:9100 > Guardar e imprimir prueba.
 */
import { createServer } from "node:net";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const arg = (nombre, defecto) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? Number(process.argv[i + 1]) : defecto;
};
const PUERTO = arg("puerto", 9100);
const ANCHO = arg("ancho", 48);
const CARPETA = join(process.cwd(), "impresiones-simuladas");

// Páginas de códigos: solo los caracteres que usa el español.
const PC850 = {
  0x80: "Ç",
  0x81: "ü",
  0x82: "é",
  0x83: "â",
  0x84: "ä",
  0x85: "à",
  0x87: "ç",
  0x88: "ê",
  0x89: "ë",
  0x8a: "è",
  0x8b: "ï",
  0x8c: "î",
  0x8d: "ì",
  0x8e: "Ä",
  0x90: "É",
  0x93: "ô",
  0x94: "ö",
  0x95: "ò",
  0x96: "û",
  0x97: "ù",
  0x99: "Ö",
  0x9a: "Ü",
  0xa0: "á",
  0xa1: "í",
  0xa2: "ó",
  0xa3: "ú",
  0xa4: "ñ",
  0xa5: "Ñ",
  0xa6: "ª",
  0xa7: "º",
  0xa8: "¿",
  0xad: "¡",
  0xb5: "Á",
  0xb6: "Â",
  0xb7: "À",
  0xb8: "©",
  0xd2: "Ê",
  0xd3: "Ë",
  0xd4: "È",
  0xd6: "Í",
  0xd7: "Î",
  0xd8: "Ï",
  0xe0: "Ó",
  0xe2: "Ô",
  0xe3: "Ò",
  0xe9: "Ú",
  0xea: "Û",
  0xeb: "Ù",
  0xf8: "°",
  0xfa: "·",
};
const CP1252 = new TextDecoder("windows-1252");
// Números de página habituales en Epson: 2 = PC850, 16 = WPC1252.
const decodificar = (bytes, pagina) =>
  pagina === 16
    ? CP1252.decode(Uint8Array.from(bytes))
    : bytes.map((b) => (b < 0x80 ? String.fromCharCode(b) : (PC850[b] ?? "?"))).join("");

function interpretar(b) {
  const salida = [];
  const avisos = [];
  let pagina = 0;
  let alineacion = 0;
  let tamano = 1;
  let texto = [];

  const renglon = (t) => {
    const cols = Math.floor(ANCHO / tamano);
    if (tamano > 1) t = t.split("").join(" "); // letra doble: se ve más ancha
    const largo = tamano > 1 ? cols * 2 - 1 : cols;
    if (t.length > largo) avisos.push(`Renglón de ${t.length} caracteres supera el ancho (${largo})`);
    const relleno =
      alineacion === 1 ? Math.floor((ANCHO - t.length) / 2) : alineacion === 2 ? ANCHO - t.length : 0;
    salida.push(" ".repeat(Math.max(0, relleno)) + t);
  };
  const centrado = (t) => " ".repeat(Math.max(0, Math.floor((ANCHO - t.length) / 2))) + t;

  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (c === 0x1b) {
      const cmd = b[++i];
      if (cmd === 0x40) {
        pagina = 0;
        alineacion = 0;
        tamano = 1;
      } else if (cmd === 0x74) pagina = b[++i];
      else if (cmd === 0x45)
        i++; // negrita: no se distingue en consola
      else if (cmd === 0x61) alineacion = b[++i];
      else if (cmd === 0x64) for (let n = b[++i]; n > 0; n--) salida.push("");
      else avisos.push(`Comando ESC 0x${cmd?.toString(16)} no reconocido`);
    } else if (c === 0x1d) {
      const cmd = b[++i];
      if (cmd === 0x21) tamano = (b[++i] & 0x0f) + 1;
      else if (cmd === 0x68 || cmd === 0x77 || cmd === 0x48) i++;
      else if (cmd === 0x56) {
        i += 2;
        salida.push("✂" + "-".repeat(ANCHO - 1));
      } else if (cmd === 0x6b) {
        const largo = b[i + 2];
        const datos = decodificar(b.slice(i + 3, i + 3 + largo), 0).replace(/^\{B/, "");
        i += 2 + largo;
        salida.push(centrado("█║▌│█│║▌║││█║▌║█"), centrado(datos));
      } else if (cmd === 0x28 && b[i + 1] === 0x6b) {
        const largo = b[i + 2] | (b[i + 3] << 8);
        const funcion = b[i + 5];
        if (funcion === 80) {
          const datos = decodificar(b.slice(i + 7, i + 4 + largo), 0);
          salida.push(centrado("▄▄▄▄▄▄▄"), centrado("█ QR  █"), centrado("▀▀▀▀▀▀▀"), centrado(datos));
        }
        i += 3 + largo;
      } else avisos.push(`Comando GS 0x${cmd?.toString(16)} no reconocido`);
    } else if (c === 0x0a) {
      renglon(decodificar(texto, pagina));
      texto = [];
    } else texto.push(c);
  }
  if (texto.length) renglon(decodificar(texto, pagina));
  // Un separador de 32 guiones es un documento de 58 mm: en un papel más ancho se ve corrido a
  // la izquierda, igual que en una impresora de 80 mm con la app configurada en 58 mm.
  if (ANCHO !== 32 && salida.includes("-".repeat(32)))
    avisos.push(
      "El documento es para papel de 58 mm y sale corrido a la izquierda. Ajuste el ancho del papel en " +
        "Impresora o abra la impresora simulada con --ancho 32.",
    );
  return { papel: salida.join("\n"), avisos, pagina };
}

mkdirSync(CARPETA, { recursive: true });
let contador = 0;

const servidor = createServer((socket) => {
  const partes = [];
  socket.on("data", (d) => partes.push(d));
  // Si la app se cierra a mitad de una impresión, se descarta ese trabajo y se sigue escuchando.
  socket.on("error", (e) => {
    partes.length = 0;
    console.log(`⚠ Conexión interrumpida (${e.code ?? e.message}); se descartó la impresión.`);
  });
  socket.on("end", () => {
    if (partes.length === 0) return;
    const bytes = [...Buffer.concat(partes)];
    const { papel, avisos, pagina } = interpretar(bytes);
    const nombre = `${new Date().toISOString().replace(/[:.]/g, "-")}-${++contador}`;
    writeFileSync(join(CARPETA, `${nombre}.txt`), papel + "\n");
    writeFileSync(join(CARPETA, `${nombre}.bin`), Buffer.from(bytes));
    const borde = "─".repeat(ANCHO + 2);
    console.log(`\n┌${borde}┐`);
    for (const l of papel.split("\n")) console.log(`│ ${l.padEnd(ANCHO)} │`);
    console.log(`└${borde}┘`);
    console.log(
      `${bytes.length} bytes, página de códigos ${pagina}. Guardado en impresiones-simuladas/${nombre}.txt`,
    );
    for (const a of avisos) console.log(`⚠ ${a}`);
  });
});
servidor.on("error", (e) => {
  console.error(
    e.code === "EADDRINUSE"
      ? `El puerto ${PUERTO} ya está en uso. Cierre la otra impresora simulada o use --puerto 9101.`
      : `No se pudo iniciar la impresora simulada: ${e.message}`,
  );
  process.exit(1);
});
servidor.listen(PUERTO, "127.0.0.1", () => {
  console.log(`Impresora simulada escuchando en 127.0.0.1:${PUERTO} (${ANCHO} columnas).`);
  console.log("En PlacaBlanca: Impresora > Red (Ethernet o Wi-Fi) > 127.0.0.1:" + PUERTO);
});
