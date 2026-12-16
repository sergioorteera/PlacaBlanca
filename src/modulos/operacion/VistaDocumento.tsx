import { type AnchoPapel, vistaPrevia } from "@/core/impresion/documento";
import { Tarjeta } from "@/ui/componentes";
import type { DocumentoMostrado } from "./documentos";

/** Lo último que se imprimió (o se intentó imprimir), tal como sale en el papel. */
export function VistaDocumento({ doc, ancho }: { doc: DocumentoMostrado | null; ancho: AnchoPapel }) {
  if (!doc) return null;
  return (
    <Tarjeta titulo={`Último documento: ${doc.titulo}`}>
      {doc.problema && <p className="mb-2 text-sm text-amber-800">No se imprimió: {doc.problema}.</p>}
      <pre className="mx-auto w-fit max-w-full overflow-auto rounded border border-slate-300 bg-white p-3 font-mono text-[11px] leading-tight">
        {vistaPrevia(doc.lineas, ancho)}
      </pre>
    </Tarjeta>
  );
}
