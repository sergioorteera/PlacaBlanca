/**
 * Escritor mínimo de libros de Excel (.xlsx, Office Open XML). Solo escribe: no lee archivos
 * de terceros, así que no expone a nadie a archivos maliciosos. Los textos van como texto
 * en línea (nunca como fórmula), los pesos como números con formato y las fechas como fechas
 * de Excel, para que se puedan sumar, filtrar y ordenar.
 *
 * Se escribe aquí en lugar de usar SheetJS porque SheetJS ya no publica en npm y la última
 * versión que hay allí tiene vulnerabilidades sin corregir.
 */
import { strToU8, zipSync } from "fflate";

export type TipoColumna = "texto" | "entero" | "pesos" | "fecha" | "fecha_hora";

export interface Columna {
  titulo: string;
  tipo: TipoColumna;
  /** Ancho en caracteres. */
  ancho?: number;
}

export type Valor = string | number | null | undefined;

export interface Hoja {
  /** Máximo 31 caracteres; sin : \ / ? * [ ] */
  nombre: string;
  /** Líneas antes de la tabla: la primera en negrilla grande, las demás normales. */
  encabezado?: string[];
  columnas: Columna[];
  filas: Valor[][];
  /** Fila de totales al final, en negrilla. */
  totales?: Valor[];
}

// Índices de estilo de styles.xml.
const E = {
  normal: 0,
  cabecera: 1,
  pesos: 2,
  fecha: 3,
  fechaHora: 4,
  entero: 5,
  titulo: 6,
  totalTexto: 7,
  totalPesos: 8,
  totalEntero: 9,
} as const;

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;$&quot;\\ #,##0;\\-&quot;$&quot;\\ #,##0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** 0 -> A, 25 -> Z, 26 -> AA. */
export function letraColumna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Escapa para XML y quita caracteres de control que Excel no acepta. */
export function escaparXml(texto: string): string {
  return (
    texto
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

/**
 * Fecha de Excel (días desde el 30/12/1899) a partir de la hora local escrita en el texto
 * ("2026-12-15T14:30:00-05:00" o "2026-12-15"): Excel no maneja zonas horarias.
 */
export function fechaExcel(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(iso);
  if (!m) return null;
  const [, a, mes, d, h = "0", min = "0", s = "0"] = m;
  const ms = Date.UTC(+a, +mes - 1, +d, +h, +min, +s) - Date.UTC(1899, 11, 30);
  return Math.round((ms / 86_400_000) * 86_400) / 86_400;
}

function nombreHojaValido(nombre: string, usados: Set<string>): string {
  const base =
    nombre
      .replace(/[:\\/?*[\]]/g, " ")
      .trim()
      .slice(0, 31) || "Hoja";
  let n = base;
  for (let i = 2; usados.has(n.toLowerCase()); i++) n = `${base.slice(0, 28)} ${i}`;
  usados.add(n.toLowerCase());
  return n;
}

function celda(ref: string, v: Valor, tipo: TipoColumna, total: boolean): string {
  if (v == null || v === "") return "";
  if (typeof v === "string" && tipo !== "fecha" && tipo !== "fecha_hora") {
    const s = total ? E.totalTexto : E.normal;
    return `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${escaparXml(v)}</t></is></c>`;
  }
  if (tipo === "fecha" || tipo === "fecha_hora") {
    const n = typeof v === "number" ? v : fechaExcel(v);
    if (n == null) return celda(ref, String(v), "texto", total);
    return `<c r="${ref}" s="${tipo === "fecha" ? E.fecha : E.fechaHora}"><v>${n}</v></c>`;
  }
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return celda(ref, String(v), "texto", total);
  const s =
    tipo === "pesos"
      ? total
        ? E.totalPesos
        : E.pesos
      : tipo === "entero"
        ? total
          ? E.totalEntero
          : E.entero
        : total
          ? E.totalTexto
          : E.normal;
  return `<c r="${ref}" s="${s}"><v>${n}</v></c>`;
}

function textoFila(r: number, celdas: string[]): string {
  return `<row r="${r}">${celdas.join("")}</row>`;
}

function hojaXml(h: Hoja): string {
  const filas: string[] = [];
  let r = 1;
  for (const [i, linea] of (h.encabezado ?? []).entries()) {
    filas.push(
      textoFila(r, [
        `<c r="A${r}" t="inlineStr" s="${i === 0 ? E.titulo : E.normal}"><is><t xml:space="preserve">${escaparXml(linea)}</t></is></c>`,
      ]),
    );
    r++;
  }
  if (h.encabezado?.length) r++; // una fila en blanco antes de la tabla
  const filaCabecera = r;
  filas.push(
    textoFila(
      r,
      h.columnas.map(
        (c, i) =>
          `<c r="${letraColumna(i)}${r}" t="inlineStr" s="${E.cabecera}"><is><t xml:space="preserve">${escaparXml(c.titulo)}</t></is></c>`,
      ),
    ),
  );
  r++;
  for (const fila of h.filas) {
    filas.push(
      textoFila(
        r,
        h.columnas.map((c, i) => celda(`${letraColumna(i)}${r}`, fila[i], c.tipo, false)),
      ),
    );
    r++;
  }
  const ultimaDatos = r - 1;
  if (h.totales) {
    filas.push(
      textoFila(
        r,
        h.columnas.map((c, i) => celda(`${letraColumna(i)}${r}`, h.totales![i], c.tipo, true)),
      ),
    );
  }
  const ultimaCol = letraColumna(Math.max(h.columnas.length - 1, 0));
  const anchos = h.columnas
    .map((c, i) => {
      const ancho = c.ancho ?? Math.min(50, Math.max(c.titulo.length + 2, c.tipo === "fecha_hora" ? 17 : 12));
      return `<col min="${i + 1}" max="${i + 1}" width="${ancho}" customWidth="1"/>`;
    })
    .join("");
  const filtro = h.filas.length > 0 ? `<autoFilter ref="A${filaCabecera}:${ultimaCol}${ultimaDatos}"/>` : "";
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${filaCabecera}" topLeftCell="A${filaCabecera + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    (anchos ? `<cols>${anchos}</cols>` : "") +
    `<sheetData>${filas.join("")}</sheetData>` +
    filtro +
    `</worksheet>`
  );
}

/** Arma el archivo .xlsx con las hojas dadas, en orden. */
export function crearLibro(hojas: Hoja[]): Uint8Array {
  if (hojas.length === 0) throw new Error("El libro necesita al menos una hoja");
  const usados = new Set<string>();
  const nombres = hojas.map((h) => nombreHojaValido(h.nombre, usados));
  const definidos = (nombres: string[]) => {
    const d = hojas
      .map((h, i) => {
        if (h.filas.length === 0) return "";
        const fila = (h.encabezado?.length ? h.encabezado.length + 1 : 0) + 1;
        const col = letraColumna(h.columnas.length - 1);
        const fin = fila + h.filas.length;
        return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escaparXml(nombres[i].replace(/'/g, "''"))}'!$A$${fila}:$${col}$${fin}</definedName>`;
      })
      .join("");
    return d ? `<definedNames>${d}</definedNames>` : "";
  };
  const archivos: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        hojas
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join("") +
        `</Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets>${nombres.map((n, i) => `<sheet name="${escaparXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
        definidos(nombres) +
        `</workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        hojas
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join("") +
        `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    ),
    "xl/styles.xml": strToU8(ESTILOS),
  };
  hojas.forEach((h, i) => {
    archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(hojaXml(h));
  });
  return zipSync(archivos, { level: 6 });
}
