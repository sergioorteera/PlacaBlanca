import type { ButtonHTMLAttributes, ReactNode } from "react";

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
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: "principal" | "secundario" }) {
  const estilos =
    variante === "principal"
      ? "bg-marca text-white hover:bg-blue-800"
      : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100";
  return (
    <button
      className={`rounded px-4 py-2 text-sm font-medium disabled:opacity-50 ${estilos} ${className}`}
      {...props}
    />
  );
}

export function Campo({
  etiqueta,
  error,
  children,
}: {
  etiqueta: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{etiqueta}</span>
      {children}
      {error && <span className="mt-1 block text-sm text-red-700">{error}</span>}
    </label>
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
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Ocurrió un error inesperado";
}
