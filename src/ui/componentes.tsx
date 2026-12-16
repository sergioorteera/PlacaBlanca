import {
  type ButtonHTMLAttributes,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
  createContext,
  useContext,
  useRef,
  useState,
} from "react";

export function Tarjeta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-lg font-semibold">{titulo}</h2>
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
    principal: "bg-marca text-white hover:bg-blue-800",
    secundario: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100",
    peligro: "bg-red-700 text-white hover:bg-red-800",
  }[variante];
  return (
    <button
      className={`rounded px-4 py-2 text-sm font-medium disabled:opacity-50 ${estilos} ${className}`}
      {...props}
    />
  );
}

/**
 * Los campos especiales (números, teléfono, documento) avisan al `Campo` que los contiene que
 * se ignoró algo o que el dato no sirve. `null` borra el aviso.
 */
const AvisoCampo = createContext<(aviso: string | null) => void>(() => {});
export const useAvisoCampo = () => useContext(AvisoCampo);

function campoDeTexto(t: EventTarget): HTMLInputElement | HTMLTextAreaElement | null {
  if (t instanceof HTMLTextAreaElement) return t;
  if (t instanceof HTMLInputElement && ["text", "password", "tel", "search", "email"].includes(t.type))
    return t;
  return null;
}

/**
 * Etiqueta, campo y mensaje. Además de los errores al guardar, da retroalimentación mientras se
 * escribe: con `maxLength`, muestra cuántos caracteres van y avisa si se quiso escribir o pegar
 * más; los campos especiales avisan por `useAvisoCampo`.
 */
export function Campo({
  etiqueta,
  error,
  children,
}: {
  etiqueta: string;
  error?: string;
  children: ReactNode;
}) {
  const [aviso, setAviso] = useState<string | null>(null);
  const [largo, setLargo] = useState<{ va: number; max: number; oculto: boolean } | null>(null);
  // El aviso de un pegado recortado debe sobrevivir al evento de escritura que viene después.
  const recortado = useRef(false);

  const medir = (e: SyntheticEvent) => {
    const t = campoDeTexto(e.target);
    if (t && t.maxLength > 0)
      setLargo({ va: t.value.length, max: t.maxLength, oculto: t.type === "password" });
  };
  const alEscribir = (e: SyntheticEvent) => {
    // Lo que el usuario escribe deja viejo el aviso anterior; el campo puede poner otro después.
    const t = campoDeTexto(e.target);
    if (recortado.current) recortado.current = false;
    // Algunos navegadores avisan de una escritura aunque el máximo la haya frenado.
    else if (!t || t.maxLength <= 0 || t.value.length < t.maxLength) setAviso(null);
    medir(e);
  };
  const alTeclear = (e: KeyboardEvent) => {
    const t = campoDeTexto(e.target);
    if (!t || t.maxLength <= 0 || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    const seleccion = (t.selectionEnd ?? 0) - (t.selectionStart ?? 0);
    if (t.value.length - seleccion >= t.maxLength) setAviso(`Llegó al máximo de ${t.maxLength} caracteres.`);
  };
  const alPegar = (e: ClipboardEvent) => {
    const t = campoDeTexto(e.target);
    if (!t || t.maxLength <= 0) return;
    const seleccion = (t.selectionEnd ?? 0) - (t.selectionStart ?? 0);
    const pegado = e.clipboardData.getData("text").length;
    if (t.value.length - seleccion + pegado > t.maxLength) {
      recortado.current = true;
      setAviso(`Se pegó solo hasta el máximo de ${t.maxLength} caracteres.`);
    }
  };

  const lleno = largo != null && largo.va >= largo.max;
  return (
    <AvisoCampo.Provider value={setAviso}>
      <label
        className="mb-3 block"
        onFocusCapture={medir}
        onInputCapture={alEscribir}
        onKeyDownCapture={alTeclear}
        onPasteCapture={alPegar}
        onBlurCapture={() => setLargo(null)}
      >
        <span className="mb-1 flex items-baseline justify-between gap-2 text-sm font-medium text-slate-700">
          <span>{etiqueta}</span>
          {largo && !largo.oculto && largo.va > 0 && (
            <span
              className={`text-xs font-normal tabular-nums ${lleno ? "text-amber-700" : "text-slate-400"}`}
              aria-live="polite"
            >
              {largo.va}/{largo.max}
            </span>
          )}
        </span>
        {children}
        {error ? (
          <span className="mt-1 block text-sm text-red-700">{error}</span>
        ) : aviso ? (
          <span className="mt-1 block text-sm text-amber-700" aria-live="polite">
            {aviso}
          </span>
        ) : null}
      </label>
    </AvisoCampo.Provider>
  );
}

export const claseEntrada =
  "w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-marca focus:outline-none";

export function Aviso({ tipo, children }: { tipo: "exito" | "error"; children: ReactNode }) {
  const estilos =
    tipo === "exito"
      ? "border-green-300 bg-green-50 text-green-900"
      : "border-red-300 bg-red-50 text-red-900";
  return <div className={`mt-3 rounded border p-3 text-sm ${estilos}`}>{children}</div>;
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
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold">{titulo}</h1>
        {descripcion && <p className="mt-1 text-sm text-slate-500">{descripcion}</p>}
      </div>
      {children && <div className="flex shrink-0 gap-2">{children}</div>}
    </div>
  );
}

export function Tabla({ columnas, children }: { columnas: string[]; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-500">
          <tr>
            {columnas.map((c) => (
              <th key={c} className="px-4 py-2 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Celda({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`px-4 py-2 ${className}`}>{children}</td>;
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
    azul: "bg-blue-100 text-blue-800",
    ambar: "bg-amber-100 text-amber-900",
    rojo: "bg-red-100 text-red-800",
  }[tono];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${estilos}`}>{children}</span>;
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onKeyDown={(e) => e.key === "Escape" && onCerrar()}
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <div className="max-h-full w-full max-w-lg overflow-auto rounded-lg bg-white p-6 shadow-xl">
        <h2 className="mb-4 text-lg font-semibold">{titulo}</h2>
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
