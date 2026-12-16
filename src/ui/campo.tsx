/**
 * Campos con retroalimentación mientras se escribe. Todo campo de la aplicación pasa por aquí
 * (ESLint no deja usar `<input>` directo en los módulos), así que todos avisan igual:
 * - Contador de caracteres y aviso al llegar al máximo o al pegar de más.
 * - Lo que avisan los campos especiales (números, teléfono, documento) con `useAvisoCampo`.
 * - Al salir del campo, lo que el navegador sabe que está mal: fecha u hora incompleta o fuera
 *   del rango permitido.
 * Los errores al guardar tienen prioridad y van en rojo; los avisos van en naranja.
 */
import {
  type ClipboardEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AyudaCampo } from "./guias";

export const claseEntrada =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-marca";

/** Los campos especiales avisan al contenedor que se ignoró algo o que el dato no sirve. */
const AvisoCampo = createContext<((aviso: string | null) => void) | null>(null);
export function useAvisoCampo(): (aviso: string | null) => void {
  return useContext(AvisoCampo) ?? (() => {});
}

function campoDeTexto(t: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  if (t instanceof HTMLTextAreaElement) return t;
  if (t instanceof HTMLInputElement && ["text", "password", "tel", "search", "email"].includes(t.type))
    return t;
  return null;
}

function fechaLegible(iso: string): string {
  const [a, m, d] = iso.split("-");
  return d && m && a ? `${d}/${m}/${a}` : iso;
}

/** Lo que el navegador marca como inválido, en palabras del parqueadero. */
function avisoDeValidez(t: HTMLInputElement): string | null {
  const v = t.validity;
  if (v.valid) return null;
  const esFecha = t.type === "date";
  if (v.badInput) return esFecha ? "La fecha está incompleta." : "La hora está incompleta.";
  if (v.rangeOverflow)
    return esFecha ? `La fecha no puede ser después del ${fechaLegible(t.max)}.` : `El máximo es ${t.max}.`;
  if (v.rangeUnderflow)
    return esFecha ? `La fecha no puede ser antes del ${fechaLegible(t.min)}.` : `El mínimo es ${t.min}.`;
  return t.validationMessage || null;
}

/** Estado y manejadores compartidos por el campo con etiqueta y el campo suelto. */
function useAvisos() {
  const [aviso, setAviso] = useState<string | null>(null);
  const [conContador, setConContador] = useState(false);
  // El aviso de un pegado recortado debe sobrevivir al evento de escritura que viene después.
  const recortado = useRef(false);
  // La última tecla llegó con el campo lleno: el navegador la frenó.
  const frenada = useRef(false);
  const contenedor = useRef<HTMLElement>(null);
  const contador = useRef<HTMLSpanElement>(null);

  // El contador se pinta después de cada render, y otra vez en el siguiente cuadro: un campo que
  // filtra lo escrito (solo números) devuelve el valor anterior después de pintar.
  const pintar = () => {
    const span = contador.current;
    const t = document.activeElement;
    const c = t && contenedor.current?.contains(t) ? campoDeTexto(t) : null;
    if (!span || !c || c.maxLength <= 0) return;
    const va = c.value.length;
    span.textContent = va > 0 ? `${va}/${c.maxLength}` : "";
    span.className = `text-xs font-normal tabular-nums ${va >= c.maxLength ? "text-amber-700" : "text-slate-400"}`;
  };
  useLayoutEffect(() => {
    pintar();
    const id = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(id);
  });

  const manejadores = {
    onFocusCapture: (e: SyntheticEvent) => {
      const t = campoDeTexto(e.target);
      setConContador(!!t && t.maxLength > 0 && t.type !== "password");
    },
    onBlurCapture: (e: FocusEvent) => {
      setConContador(false);
      if (e.target instanceof HTMLInputElement && !campoDeTexto(e.target)) setAviso(avisoDeValidez(e.target));
    },
    onInputCapture: () => {
      // Lo que se escribe deja viejo el aviso anterior; el campo puede poner otro después.
      // Algunos navegadores avisan de una escritura aunque el máximo la haya frenado.
      if (recortado.current) recortado.current = false;
      else if (!frenada.current) setAviso(null);
      frenada.current = false;
    },
    onKeyDownCapture: (e: KeyboardEvent) => {
      frenada.current = false;
      const t = campoDeTexto(e.target);
      if (!t || t.maxLength <= 0 || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      const seleccion = (t.selectionEnd ?? 0) - (t.selectionStart ?? 0);
      if (t.value.length - seleccion >= t.maxLength) {
        frenada.current = true;
        setAviso(`Llegó al máximo de ${t.maxLength} caracteres.`);
      }
    },
    onPasteCapture: (e: ClipboardEvent) => {
      const t = campoDeTexto(e.target);
      if (!t || t.maxLength <= 0) return;
      const seleccion = (t.selectionEnd ?? 0) - (t.selectionStart ?? 0);
      const pegado = e.clipboardData.getData("text").length;
      if (t.value.length - seleccion + pegado > t.maxLength) {
        recortado.current = true;
        setAviso(`Se pegó solo hasta el máximo de ${t.maxLength} caracteres.`);
      }
    },
  };
  return { aviso, setAviso, conContador, contenedor, contador, manejadores };
}

function Mensaje({ error, aviso, flotante }: { error?: string; aviso: string | null; flotante?: boolean }) {
  const texto = error ?? aviso;
  if (!texto) return null;
  const posicion = flotante
    ? "absolute top-full left-0 z-10 mt-0.5 rounded bg-white px-1 text-xs whitespace-nowrap shadow-sm"
    : "mt-1 block text-sm";
  return (
    <span className={`${posicion} ${error ? "text-red-700" : "text-amber-700"}`} aria-live="polite">
      {texto}
    </span>
  );
}

/** Dentro de un `Campo` los campos no ponen su propio contenedor de avisos. */
const EnCampo = createContext(false);

/** Etiqueta, campo y mensaje. */
export function Campo({
  etiqueta,
  error,
  ayuda,
  className = "mb-3 block",
  children,
}: {
  etiqueta: string;
  error?: string;
  /** Explicación corta para campos poco obvios; se oculta con las guías. */
  ayuda?: ReactNode;
  /** Margen y tamaño del campo completo. */
  className?: string;
  children: ReactNode;
}) {
  const { aviso, setAviso, conContador, contenedor, contador, manejadores } = useAvisos();
  return (
    <AvisoCampo.Provider value={setAviso}>
      <EnCampo.Provider value>
        <label ref={contenedor as React.RefObject<HTMLLabelElement>} className={className} {...manejadores}>
          <span className="mb-1 flex items-baseline justify-between gap-2 text-sm font-semibold text-slate-700">
            <span>{etiqueta}</span>
            {conContador && <span ref={contador} aria-live="polite" />}
          </span>
          {children}
          {ayuda && !error && !aviso && <AyudaCampo>{ayuda}</AyudaCampo>}
          <Mensaje error={error} aviso={aviso} />
        </label>
      </EnCampo.Provider>
    </AvisoCampo.Provider>
  );
}

/**
 * Contenedor de avisos para un campo sin etiqueta (buscadores, filtros, la placa de entrada):
 * el mensaje flota debajo para no mover lo que hay alrededor.
 */
function Suelto({ clase, children }: { clase?: string; children: ReactNode }) {
  const { aviso, setAviso, conContador, contenedor, contador, manejadores } = useAvisos();
  return (
    <AvisoCampo.Provider value={setAviso}>
      <EnCampo.Provider value>
        <span
          ref={contenedor as React.RefObject<HTMLSpanElement>}
          className={`relative block ${clase ?? ""}`}
          {...manejadores}
        >
          {children}
          {conContador && (
            <span className="pointer-events-none absolute -top-2 right-2 rounded bg-white px-1 leading-none">
              <span ref={contador} />
            </span>
          )}
          <Mensaje aviso={aviso} flotante />
        </span>
      </EnCampo.Provider>
    </AvisoCampo.Provider>
  );
}

/** Pone el contenedor de avisos si el campo no está dentro de un `Campo`. */
export function ConAvisos({ contenedor, children }: { contenedor?: string; children: ReactNode }) {
  return useContext(EnCampo) ? <>{children}</> : <Suelto clase={contenedor}>{children}</Suelto>;
}

type AtributosEntrada = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "maxLength"> & {
  /** Todo campo de texto tiene un máximo: así se puede avisar al llegar a él. */
  maxLength: number;
  type?: "text" | "password" | "search" | "email";
  /** Clases del contenedor cuando el campo va sin `Campo` (por ejemplo "ml-auto w-64"). */
  contenedor?: string;
  ref?: React.Ref<HTMLInputElement>;
};

/** Campo de texto. */
export function Entrada({ className = claseEntrada, contenedor, ...props }: AtributosEntrada) {
  return (
    <ConAvisos contenedor={contenedor}>
      <input className={className} {...props} />
    </ConAvisos>
  );
}

type AtributosFecha = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  valor: string;
  onCambio: (valor: string) => void;
  contenedor?: string;
};

/**
 * Fecha u hora del navegador. Avisa al salir si quedó incompleta o fuera de `min`/`max`, y
 * vuelve a revisar cuando el valor o el rango cambian desde fuera (un atajo, el otro extremo).
 */
function FechaHora({
  tipo,
  valor,
  onCambio,
  className = claseEntrada,
  ...props
}: AtributosFecha & { tipo: "date" | "time" }) {
  const ref = useRef<HTMLInputElement>(null);
  const avisar = useAvisoCampo();
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el) avisar(avisoDeValidez(el));
  }, [valor, props.min, props.max, avisar]);
  return (
    <input
      ref={ref}
      type={tipo}
      className={className}
      value={valor}
      onChange={(e) => onCambio(e.target.value)}
      {...props}
    />
  );
}

/** Fecha (AAAA-MM-DD). */
export function EntradaFecha({ contenedor, ...props }: AtributosFecha) {
  return (
    <ConAvisos contenedor={contenedor}>
      <FechaHora tipo="date" {...props} />
    </ConAvisos>
  );
}

/** Hora (HH:MM). */
export function EntradaHora({ contenedor, ...props }: AtributosFecha) {
  return (
    <ConAvisos contenedor={contenedor}>
      <FechaHora tipo="time" {...props} />
    </ConAvisos>
  );
}
