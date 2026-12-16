/**
 * Campos de números. Son campos de texto que solo aceptan dígitos (sin flechas para subir y
 * bajar, sin decimales ni notación científica) y no dejan escribir más de lo permitido. El
 * dinero se muestra en pesos colombianos con punto de miles: $ 1.500 COP.
 */
import { type InputHTMLAttributes, useLayoutEffect, useRef } from "react";
import { formatearPesos } from "@/core/dinero";
import { validarTelefono } from "@/core/validacion/colombia";
import { ConAvisos, claseEntrada, useAvisoCampo } from "./campo";

/** Solo los dígitos del texto, sin ceros a la izquierda y como mucho `maxDigitos`. */
export function digitosDe(texto: string, maxDigitos: number): string {
  return texto
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, maxDigitos);
}

/** 1234567 → 1.234.567 */
export function formatearMiles(digitos: string): string {
  return digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

type Atributos = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "inputMode" | "max" | "min" | "step" | "maxLength"
>;

interface PropsNumero extends Atributos {
  valor: number | null;
  onCambio: (valor: number | null) => void;
  /** El mayor valor que se deja escribir. Define cuántos dígitos caben. */
  max: number;
  /** Texto pequeño a la derecha, dentro del campo (por ejemplo "min"). */
  sufijo?: string;
}

function CampoDigitos({
  valor,
  onCambio,
  max,
  miles,
  prefijo,
  sufijo,
  className = "",
  ...props
}: PropsNumero & { miles: boolean; prefijo?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const avisar = useAvisoCampo();
  // Dígitos que había antes del cursor: al reformatear, el cursor vuelve a quedar tras ellos.
  const cursor = useRef<number | null>(null);
  const maxDigitos = String(max).length;
  const digitos = valor == null ? "" : String(valor);
  const texto = miles ? formatearMiles(digitos) : digitos;

  useLayoutEffect(() => {
    const el = ref.current;
    if (cursor.current == null || !el || document.activeElement !== el) return;
    let vistos = 0;
    let pos = 0;
    while (pos < texto.length && vistos < cursor.current) {
      if (/\d/.test(texto[pos]!)) vistos++;
      pos++;
    }
    cursor.current = null;
    el.setSelectionRange(pos, pos);
  });

  return (
    <div className={`relative ${className}`}>
      {prefijo && (
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-slate-500">
          {prefijo}
        </span>
      )}
      <input
        ref={ref}
        {...props}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className={`${claseEntrada} tabular-nums ${prefijo ? "pl-7" : ""} ${sufijo ? "pr-12" : ""}`}
        value={texto}
        onChange={(e) => {
          const crudo = e.target.value;
          const antes = crudo.slice(0, e.target.selectionStart ?? crudo.length);
          const nuevos = digitosDe(crudo, maxDigitos);
          cursor.current = Math.min(digitosDe(antes, maxDigitos).length, nuevos.length);
          // Lo que pase del máximo no entra: queda el valor anterior.
          const n = nuevos === "" ? null : Number(nuevos);
          // Con todos los dígitos, sin recortar: así se nota cuando se escribió uno de más.
          const pasa = Number(digitosDe(crudo, 16) || "0") > max;
          const sobra = crudo.replace(/[\d.\s$]/g, "") !== "";
          avisar(
            pasa
              ? `El máximo es ${miles ? formatearPesos(max) : max}.`
              : sobra
                ? miles
                  ? "Escriba solo números, sin centavos: el punto de miles se pone solo."
                  : "Escriba solo números enteros."
                : null,
          );
          onCambio(pasa ? valor : n);
        }}
      />
      {sufijo && (
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500">
          {sufijo}
        </span>
      )}
    </div>
  );
}

/** Pesos colombianos enteros: $ 1.500 COP. */
export function EntradaPesos({
  max = 10_000_000,
  ...props
}: Omit<PropsNumero, "max" | "sufijo"> & { max?: number }) {
  return (
    <ConAvisos>
      <CampoDigitos {...props} max={max} miles prefijo="$" sufijo="COP" />
    </ConAvisos>
  );
}

/** Enteros sin signo: cupos, minutos, días, cantidades. */
export function EntradaEntero(props: PropsNumero) {
  return (
    <ConAvisos>
      <CampoDigitos {...props} miles={false} />
    </ConAvisos>
  );
}

type PropsTexto = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "maxLength"> & {
  valor: string;
  onCambio: (valor: string) => void;
};

/** Celular o fijo de Colombia: solo dígitos, hasta 10. */
export function EntradaTelefono(props: PropsTexto) {
  return (
    <ConAvisos>
      <Telefono {...props} />
    </ConAvisos>
  );
}

function Telefono({ valor, onCambio, className = claseEntrada, ...props }: PropsTexto) {
  const avisar = useAvisoCampo();
  return (
    <input
      {...props}
      type="tel"
      inputMode="numeric"
      autoComplete="off"
      placeholder={props.placeholder ?? "3001234567"}
      className={className}
      maxLength={10}
      value={valor}
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, "");
        if (/[^\d\s()+-]/.test(e.target.value)) avisar("El teléfono lleva solo números.");
        // Si pegan el número con +57, se quita el indicativo del país.
        onCambio((d.length > 10 && d.startsWith("57") ? d.slice(2) : d).slice(0, 10));
      }}
      onBlur={(e) => {
        avisar(validarTelefono(valor));
        props.onBlur?.(e);
      }}
    />
  );
}

type PropsDocumento = PropsTexto & {
  largoMaximo: number;
  conLetras?: boolean;
  /** Regla que se revisa al salir del campo; devuelve el mensaje o null. */
  validar?: (valor: string) => string | null;
};

/**
 * Documento de identidad: dígitos y, para NIT, un guion antes del dígito de verificación;
 * el pasaporte admite letras.
 */
export function EntradaDocumento(props: PropsDocumento) {
  return (
    <ConAvisos>
      <Documento {...props} />
    </ConAvisos>
  );
}

function Documento({
  valor,
  onCambio,
  largoMaximo,
  conLetras = false,
  validar,
  className = claseEntrada,
  ...props
}: PropsDocumento) {
  const avisar = useAvisoCampo();
  return (
    <input
      {...props}
      type="text"
      inputMode={conLetras ? "text" : "numeric"}
      autoComplete="off"
      className={className}
      maxLength={largoMaximo}
      value={valor}
      onChange={(e) => {
        const v = e.target.value.toUpperCase();
        const limpio = conLetras
          ? v.replace(/[^A-Z0-9]/g, "")
          : v.replace(/[^\d-]/g, "").replace(/(?<=-.*)-/g, "");
        if (limpio.length < v.replace(/[\s.]/g, "").length)
          avisar(
            conLetras
              ? "Use solo letras y números."
              : "Use solo números (y un guion antes del dígito de verificación).",
          );
        onCambio(limpio.slice(0, largoMaximo));
      }}
      onBlur={(e) => {
        if (validar) avisar(validar(valor));
        props.onBlur?.(e);
      }}
    />
  );
}
