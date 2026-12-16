import type { ReactNode } from "react";
import { Tecla } from "@/ui/componentes";

/** Panel de trabajo de la operación, con su atajo de teclado a la vista. */
export function Panel({
  titulo,
  tecla,
  className = "",
  children,
}: {
  titulo: string;
  tecla: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className={`rounded-[10px] border border-slate-200 bg-white p-5 ${className}`}
    >
      <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
        {titulo}
        <Tecla>{tecla}</Tecla>
      </h2>
      {children}
    </section>
  );
}
