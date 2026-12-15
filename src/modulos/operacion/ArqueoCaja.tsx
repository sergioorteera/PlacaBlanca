/** Conteo de billetes y monedas: el total pasa a ser el efectivo contado. */
import { DENOMINACIONES, type Conteo, totalConteo } from "@/core/caja/arqueo";
import { formatearPesos } from "@/core/dinero";

export function ArqueoCaja({ conteo, onCambio }: { conteo: Conteo; onCambio: (c: Conteo) => void }) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
        {DENOMINACIONES.map((d) => {
          const cant = conteo[String(d)];
          return (
            <label key={d} className="flex items-center gap-2">
              <span className="w-20 text-right text-slate-600">{formatearPesos(d)}</span>
              <span className="text-slate-400">x</span>
              <input
                type="number"
                min={0}
                step={1}
                className="w-20 rounded border border-slate-300 px-2 py-1"
                value={cant ?? ""}
                onChange={(e) => {
                  const v = e.target.value === "" ? undefined : Number(e.target.value);
                  onCambio({ ...conteo, [String(d)]: v });
                }}
              />
              <span className="text-xs text-slate-500">{cant ? formatearPesos(cant * d) : ""}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-base font-semibold">
        Total contado: {formatearPesos(totalConteoSeguro(conteo))}
      </p>
    </div>
  );
}

/** Total que no falla con cantidades a medio escribir (decimales): las ignora. */
export function totalConteoSeguro(conteo: Conteo): number {
  const limpio = Object.fromEntries(
    Object.entries(conteo).filter(([, c]) => c != null && Number.isInteger(c) && c >= 0),
  );
  return totalConteo(limpio);
}
