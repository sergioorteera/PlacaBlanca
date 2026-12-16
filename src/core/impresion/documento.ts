/**
 * Un documento impreso es una lista de líneas. TypeScript decide el diseño;
 * Rust solo traduce estas líneas a bytes ESC/POS.
 */
export type Alineacion = "izquierda" | "centro" | "derecha";

export type Linea =
  | { tipo: "texto"; texto: string; negrita?: boolean; tamano?: 1 | 2; alineacion?: Alineacion }
  | { tipo: "barras"; datos: string; alineacion?: Alineacion }
  | { tipo: "qr"; datos: string; tamano?: number; alineacion?: Alineacion }
  | { tipo: "avanzar"; lineas: number }
  | { tipo: "corte" };

export type AnchoPapel = 58 | 80;

/** Columnas con la fuente A: 48 en papel de 80 mm y 32 en papel de 58 mm. */
export function columnas(ancho: AnchoPapel, tamano: 1 | 2 = 1): number {
  const base = ancho === 80 ? 48 : 32;
  return Math.floor(base / tamano);
}

export function separador(cols: number, caracter = "-"): Linea {
  return { tipo: "texto", texto: caracter.repeat(cols) };
}

/** Texto a la izquierda y valor a la derecha en una sola línea. Recorta la izquierda si no cabe. */
export function dosColumnas(izquierda: string, derecha: string, cols: number): string {
  const espacio = cols - derecha.length - 1;
  if (espacio < 1) return derecha.slice(0, cols);
  const izq = izquierda.length > espacio ? izquierda.slice(0, espacio) : izquierda;
  return izq + " ".repeat(cols - izq.length - derecha.length) + derecha;
}

/** Parte un texto en renglones de máximo `cols` caracteres sin cortar palabras cuando se puede. */
export function partirTexto(texto: string, cols: number): string[] {
  const renglones: string[] = [];
  for (const parrafo of texto.split("\n")) {
    // Si cabe, se deja tal cual para respetar los espacios de alineación (por ejemplo en dosColumnas).
    if (parrafo.length <= cols) {
      renglones.push(parrafo);
      continue;
    }
    let actual = "";
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      let p = palabra;
      while (p.length > cols) {
        if (actual) {
          renglones.push(actual);
          actual = "";
        }
        renglones.push(p.slice(0, cols));
        p = p.slice(cols);
      }
      if (!actual) actual = p;
      else if (actual.length + 1 + p.length <= cols) actual += " " + p;
      else {
        renglones.push(actual);
        actual = p;
      }
    }
    renglones.push(actual);
  }
  return renglones;
}

type EstiloTexto = Omit<Extract<Linea, { tipo: "texto" }>, "tipo" | "texto">;

/**
 * Texto que puede no caber en un renglón: lo parte por palabras según el ancho y el tamaño,
 * para que la impresora no lo corte en mitad de una palabra.
 */
export function parrafo(texto: string, ancho: AnchoPapel, estilo: EstiloTexto = {}): Linea[] {
  return partirTexto(texto, columnas(ancho, estilo.tamano ?? 1)).map((r) => ({
    tipo: "texto",
    texto: r,
    ...estilo,
  }));
}

/** Vista previa en texto plano, para mostrar en pantalla lo que saldrá en el papel. */
export function vistaPrevia(lineas: Linea[], ancho: AnchoPapel): string {
  const cols = columnas(ancho);
  const alinear = (t: string, a: Alineacion | undefined, c: number) => {
    if (a === "centro") return " ".repeat(Math.max(0, Math.floor((c - t.length) / 2))) + t;
    if (a === "derecha") return " ".repeat(Math.max(0, c - t.length)) + t;
    return t;
  };
  const salida: string[] = [];
  for (const l of lineas) {
    switch (l.tipo) {
      case "texto": {
        const tamano = l.tamano ?? 1;
        // La letra grande ocupa el doble de ancho en el papel: en pantalla se separan las letras
        // para que mida lo mismo y se alinee sobre todo el ancho, como en la impresora.
        for (const r of partirTexto(l.texto, columnas(ancho, tamano)))
          salida.push(alinear(tamano > 1 ? r.split("").join(" ") : r, l.alineacion, cols));
        break;
      }
      case "barras":
        salida.push(alinear(`||| ${l.datos} |||`, l.alineacion, cols));
        break;
      case "qr":
        salida.push(alinear(`[QR: ${l.datos}]`, l.alineacion, cols));
        break;
      case "avanzar":
        for (let i = 0; i < l.lineas; i++) salida.push("");
        break;
      case "corte":
        salida.push("✂" + "-".repeat(cols - 1));
        break;
    }
  }
  return salida.join("\n");
}
