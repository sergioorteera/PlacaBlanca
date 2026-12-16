import { useEffect, useRef, useState } from "react";
import { RouterProvider } from "@tanstack/react-router";
import { enEscritorio } from "@/data/plataforma/nativo";
import { AsistenteInicial } from "@/modulos/acceso/AsistenteInicial";
import { PantallaIngreso } from "@/modulos/acceso/PantallaIngreso";
import { PantallaPrimerAdmin } from "@/modulos/acceso/PantallaPrimerAdmin";
import { useCerrarSesion, useHayUsuarios, useSesionConsulta } from "@/modulos/acceso/sesion";
import { useParqueadero } from "@/modulos/parqueadero/consultas";
import { router } from "./router";

/**
 * Puerta de entrada: primera instalación, inicio de sesión o la aplicación.
 * También bloquea la sesión tras los minutos de inactividad configurados.
 */
export function Acceso() {
  const hayUsuarios = useHayUsuarios();
  const sesion = useSesionConsulta();
  const [bloqueada, setBloqueada] = useState(false);

  if (!enEscritorio()) {
    return (
      <div className="p-8 text-sm text-amber-900">
        PlacaBlanca debe abrirse como aplicación de escritorio (<code>npm run tauri dev</code>). En el
        navegador no hay base de datos ni impresora.
      </div>
    );
  }
  if (hayUsuarios.isPending || sesion.isPending) return null;
  if (hayUsuarios.data === false) return <PantallaPrimerAdmin />;
  if (!sesion.data)
    return <PantallaIngreso aviso={bloqueada ? "La sesión se cerró por inactividad." : undefined} />;
  return <ConSesion esAdmin={sesion.data.rol === "admin"} onBloqueo={() => setBloqueada(true)} />;
}

/** Solo se monta con la sesión abierta: sus consultas necesitan sesión en la capa nativa. */
function ConSesion({ esAdmin, onBloqueo }: { esAdmin: boolean; onBloqueo: () => void }) {
  const parqueadero = useParqueadero();
  // El administrador ve el asistente de primer uso hasta que lo termina u omite. Si la
  // consulta falla, sigue a la aplicación: el asistente se ofrecerá en el próximo ingreso.
  const asistente = esAdmin && parqueadero.data?.asistente_completado === 0;
  if (parqueadero.isPending) return null;
  return (
    <>
      <BloqueoInactividad onBloqueo={onBloqueo} />
      {asistente ? <AsistenteInicial /> : <RouterProvider router={router} />}
    </>
  );
}

const EVENTOS = ["mousemove", "mousedown", "keydown", "wheel", "touchstart"] as const;

function BloqueoInactividad({ onBloqueo }: { onBloqueo: () => void }) {
  const minutos = useParqueadero().data?.minutos_bloqueo ?? 0;
  const cerrar = useCerrarSesion();
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { mutate } = cerrar;

  useEffect(() => {
    if (minutos <= 0) return;
    const reiniciar = () => {
      clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => {
        onBloqueo();
        mutate();
      }, minutos * 60_000);
    };
    reiniciar();
    for (const e of EVENTOS) window.addEventListener(e, reiniciar, { passive: true });
    return () => {
      clearTimeout(temporizador.current);
      for (const e of EVENTOS) window.removeEventListener(e, reiniciar);
    };
  }, [minutos, mutate, onBloqueo]);

  return null;
}
