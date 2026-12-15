/** Elige el periodo de un reporte: atajos (hoy, este mes...) o dos fechas. */
import { NOMBRE_RANGO, type Rango, type RangoRapido, rangoRapido } from "@/core/contabilidad/periodos";
import { Boton, claseEntrada } from "@/ui/componentes";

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
      <label className="text-sm text-slate-700">
        <span className="mb-1 block">Desde</span>
        <input
          type="date"
          className={claseEntrada}
          value={rango.desde}
          max={rango.hasta}
          onChange={(e) => e.target.value && onCambio({ ...rango, desde: e.target.value })}
        />
      </label>
      <label className="text-sm text-slate-700">
        <span className="mb-1 block">Hasta</span>
        <input
          type="date"
          className={claseEntrada}
          value={rango.hasta}
          min={rango.desde}
          onChange={(e) => e.target.value && onCambio({ ...rango, hasta: e.target.value })}
        />
      </label>
    </div>
  );
}
