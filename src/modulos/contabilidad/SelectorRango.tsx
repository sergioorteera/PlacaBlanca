/** Elige el periodo de un reporte: atajos (hoy, este mes...) o dos fechas. */
import { NOMBRE_RANGO, type Rango, type RangoRapido, rangoRapido } from "@/core/contabilidad/periodos";
import { Boton, Campo, EntradaFecha } from "@/ui/componentes";

const ATAJOS = Object.keys(NOMBRE_RANGO) as RangoRapido[];

export function SelectorRango({ rango, onCambio }: { rango: Rango; onCambio: (r: Rango) => void }) {
  const activo = ATAJOS.find((a) => {
    const r = rangoRapido(a);
    return r.desde === rango.desde && r.hasta === rango.hasta;
  });
  return (
    <div className="mb-6 flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap gap-1">
        {ATAJOS.map((a) => (
          <Boton
            key={a}
            type="button"
            variante={a === activo ? "principal" : "secundario"}
            className="whitespace-nowrap"
            onClick={() => onCambio(rangoRapido(a))}
          >
            {NOMBRE_RANGO[a]}
          </Boton>
        ))}
      </div>
      <Campo etiqueta="Desde" className="block">
        <EntradaFecha
          valor={rango.desde}
          max={rango.hasta}
          onCambio={(v) => v && onCambio({ ...rango, desde: v })}
        />
      </Campo>
      <Campo etiqueta="Hasta" className="block">
        <EntradaFecha
          valor={rango.hasta}
          min={rango.desde}
          onCambio={(v) => v && onCambio({ ...rango, hasta: v })}
        />
      </Campo>
    </div>
  );
}
