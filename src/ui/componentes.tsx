import { type ButtonHTMLAttributes, type ReactNode, createContext, useContext } from "react";

export function Tarjeta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mb-5 rounded-[10px] border border-slate-200 bg-white p-5">
      <h2 className="mb-4 text-base font-bold text-slate-900">{titulo}</h2>
      {children}
    </section>
  );
}

export function Boton({
  variante = "principal",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: "principal" | "secundario" | "peligro" }) {
  const estilos = {
    principal: "bg-marca text-white hover:bg-slate-900 disabled:bg-slate-300 disabled:text-slate-600",
    secundario:
      "border border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50",
    peligro: "bg-red-700 text-white hover:bg-red-800 disabled:opacity-50",
  }[variante];
  return (
    <button
      className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${estilos} ${className}`}
      {...props}
    />
  );
}

export { AyudaCampo, Guia, ProveedorGuias, useGuias } from "./guias";
export { Campo, ConAvisos, Entrada, EntradaFecha, EntradaHora, claseEntrada, useAvisoCampo } from "./campo";

export function Aviso({ tipo, children }: { tipo: "exito" | "error"; children: ReactNode }) {
  const estilos =
    tipo === "exito"
      ? "border-green-700 bg-green-50 text-green-900"
      : "border-red-700 bg-red-50 text-red-900";
  return (
    <div
      role={tipo === "error" ? "alert" : "status"}
      className={`mt-3 rounded-md border-l-4 px-3 py-2.5 text-sm ${estilos}`}
    >
      {children}
    </div>
  );
}

/** Los errores de Rust llegan como texto; los de JS como Error. */
export function mensajeError(e: unknown): string {
  const texto = typeof e === "string" ? e : e instanceof Error ? e.message : "";
  if (!texto) return "Ocurrió un error inesperado";
  // Traducir las restricciones de la base a algo que el usuario entienda.
  if (texto.includes("UNIQUE constraint failed")) return "Ya existe un registro con ese nombre.";
  if (texto.includes("FOREIGN KEY constraint failed"))
    return "El dato está relacionado con otro que no existe.";
  if (texto.includes("CHECK constraint failed")) return "Algún valor no es válido. Revise los campos.";
  const aborto = /Error de base de datos: (.+)$/.exec(texto);
  return aborto && !aborto[1].includes("constraint") ? aborto[1] : texto;
}

/** Encabezado de pantalla con título, descripción y acciones a la derecha. */
export function Encabezado({
  titulo,
  descripcion,
  children,
}: {
  titulo: string;
  descripcion?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 border-b border-slate-200 pb-4">
      <div>
        <h1 className="text-[1.625rem] leading-tight font-bold tracking-tight text-slate-900">{titulo}</h1>
        {descripcion && <p className="mt-1 max-w-2xl text-sm text-slate-500">{descripcion}</p>}
      </div>
      {children && <div className="flex shrink-0 gap-2">{children}</div>}
    </div>
  );
}

const ColumnasTabla = createContext(1);

export function Tabla({ columnas, children }: { columnas: string[]; children: ReactNode }) {
  return (
    <ColumnasTabla.Provider value={columnas.length}>
      <div className="overflow-x-auto rounded-[10px] border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              {columnas.map((c) => (
                <th key={c} className="px-4 py-2.5 font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">{children}</tbody>
        </table>
      </div>
    </ColumnasTabla.Provider>
  );
}

/** Fila de una tabla vacía: dice qué pasa y qué hacer, a lo ancho de toda la tabla. */
export function FilaVacia({ children }: { children: ReactNode }) {
  const columnas = useContext(ColumnasTabla);
  return (
    <tr>
      <td colSpan={columnas} className="px-4 py-8 text-center text-slate-500">
        {children}
      </td>
    </tr>
  );
}

export function Celda({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`px-4 py-2.5 ${className}`}>{children}</td>;
}

export function Insignia({
  tono = "gris",
  children,
}: {
  tono?: "verde" | "gris" | "azul" | "ambar" | "rojo";
  children: ReactNode;
}) {
  const estilos = {
    verde: "bg-green-100 text-green-800",
    gris: "bg-slate-100 text-slate-600",
    azul: "bg-blue-100 text-slate-800",
    ambar: "bg-amber-100 text-amber-900",
    rojo: "bg-red-100 text-red-800",
  }[tono];
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${estilos}`}>
      {children}
    </span>
  );
}

/** Placa de vehículo con la apariencia de una placa colombiana. */
export function Placa({ placa, tamano = "normal" }: { placa: string; tamano?: "normal" | "grande" }) {
  const t = tamano === "grande" ? "px-3 py-1.5 text-[2rem]" : "min-w-[5.5rem] px-2 py-[3px] text-[1.0625rem]";
  return <span className={`placa ${t}`}>{placa}</span>;
}

/** Tecla de un atajo de teclado, por ejemplo F2. */
export function Tecla({ children, oscura = false }: { children: ReactNode; oscura?: boolean }) {
  const t = oscura
    ? "border-slate-600 bg-slate-700 text-slate-100"
    : "border-slate-300 border-b-slate-400 bg-white text-slate-700";
  return (
    <kbd
      className={`inline-block rounded border border-b-2 px-1.5 py-px font-sans text-[0.6875rem] leading-4 font-bold ${t}`}
    >
      {children}
    </kbd>
  );
}

export function Casilla({
  etiqueta,
  marcada,
  onCambio,
}: {
  etiqueta: string;
  marcada: boolean;
  onCambio: (v: boolean) => void;
}) {
  return (
    <label className="mb-3 flex items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        className="h-4 w-4 accent-[var(--color-marca)]"
        checked={marcada}
        onChange={(e) => onCambio(e.target.checked)}
      />
      {etiqueta}
    </label>
  );
}

/** Ventana modal. Se cierra con Escape o con el botón Cancelar del contenido. */
export function Dialogo({
  titulo,
  abierto,
  onCerrar,
  children,
}: {
  titulo: string;
  abierto: boolean;
  onCerrar: () => void;
  children: ReactNode;
}) {
  if (!abierto) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onKeyDown={(e) => e.key === "Escape" && onCerrar()}
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <div className="max-h-full w-full max-w-lg overflow-auto rounded-xl border border-slate-300 bg-white p-6 shadow-[0_24px_48px_-12px_rgb(23_30_27/0.35)]">
        <h2 className="mb-4 text-lg font-bold">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

export function AccionesDialogo({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex justify-end gap-2">{children}</div>;
}

/**
 * Convierte el valor de un `<input type="number">` en número; vacío es null.
 * El navegador siempre usa punto decimal, así que no se quitan puntos: un decimal
 * llega como decimal y la validación de enteros lo rechaza.
 */
export function numeroDe(texto: string): number | null {
  if (texto.trim() === "") return null;
  const n = Number(texto);
  return Number.isFinite(n) ? n : null;
}

/** Errores de una validación de Zod (`safeParse`) por campo; vacío si pasó. */
export function erroresDe(r: {
  success: boolean;
  error?: { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
}): Record<string, string> {
  return r.success || !r.error ? {} : erroresPorCampo(r.error.issues);
}

/** Errores de Zod agrupados por campo: { campo: "mensaje" }. */
export function erroresPorCampo(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Record<string, string> {
  const r: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? "");
    if (!r[k]) r[k] = i.message;
  }
  return r;
}
