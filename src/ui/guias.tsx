/**
 * Guías de uso: textos que explican para qué sirve cada pantalla y cada campo poco obvio.
 * En un parqueadero el personal cambia seguido, así que vienen encendidas; quien ya conoce el
 * sistema las oculta desde el menú o desde cualquier guía. La preferencia queda en este equipo.
 */
import { type ReactNode, createContext, useCallback, useContext, useMemo, useState } from "react";

const CLAVE = "placablanca.guias";

interface EstadoGuias {
  visibles: boolean;
  alternar: () => void;
}

const Guias = createContext<EstadoGuias>({ visibles: true, alternar: () => {} });

function leer(): boolean {
  try {
    return localStorage.getItem(CLAVE) !== "ocultas";
  } catch {
    return true;
  }
}

export function ProveedorGuias({ children }: { children: ReactNode }) {
  const [visibles, setVisibles] = useState(leer);
  const alternar = useCallback(() => {
    setVisibles((v) => {
      try {
        localStorage.setItem(CLAVE, v ? "ocultas" : "visibles");
      } catch {
        // Sin almacenamiento la preferencia dura solo esta sesión.
      }
      return !v;
    });
  }, []);
  const valor = useMemo(() => ({ visibles, alternar }), [visibles, alternar]);
  return <Guias.Provider value={valor}>{children}</Guias.Provider>;
}

export const useGuias = () => useContext(Guias);

/**
 * Explicación de una pantalla o de una sección: qué se hace aquí y en qué orden.
 * Los pasos, si los hay, van como lista numerada porque sí son una secuencia.
 */
export function Guia({ children, pasos }: { children?: ReactNode; pasos?: ReactNode[] }) {
  const { visibles, alternar } = useGuias();
  if (!visibles) return null;
  return (
    <aside
      aria-label="Guía"
      className="mb-5 flex gap-3 rounded-[10px] border border-slate-200 bg-white/70 px-4 py-3 text-sm text-slate-700"
    >
      <span
        aria-hidden
        className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 font-serif text-xs font-bold text-white italic"
      >
        i
      </span>
      <div className="min-w-0 flex-1 leading-relaxed">
        {children && <div className="max-w-[70ch]">{children}</div>}
        {pasos && (
          <ol className="mt-1.5 max-w-[70ch] list-decimal space-y-0.5 pl-5 marker:font-semibold marker:text-slate-500">
            {pasos.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        )}
      </div>
      <button
        type="button"
        onClick={alternar}
        className="self-start text-xs whitespace-nowrap text-slate-500 underline hover:text-slate-800"
      >
        Ocultar guías
      </button>
    </aside>
  );
}

/** Texto de ayuda bajo un campo. Se oculta con las guías. */
export function AyudaCampo({ children }: { children: ReactNode }) {
  const { visibles } = useGuias();
  if (!visibles) return null;
  return <span className="mt-1 block text-xs leading-snug font-normal text-slate-500">{children}</span>;
}
