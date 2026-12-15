//! Capa nativa de PlacaBlanca. Solo hace lo que el navegador no puede:
//! escribir la base, imprimir y (en módulos siguientes) copias de seguridad y licencia.

mod db;
mod error;
mod impresion;
mod permisos;
mod sesion;

use std::path::PathBuf;

use serde_json::{Map, Value};
use tauri::{Manager, State};

use db::{Base, EstadoBase, ResultadoSentencia, Sentencia};
use error::{Error, Resultado};
use impresion::Trabajo;
use impresion::transporte::ImpresorasDisponibles;
use permisos::Rol;
use sesion::{CambiosUsuario, EstadoSesion, NuevoUsuario, Sesion};

struct RutaBase(PathBuf);

#[tauri::command]
async fn consultar(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    sql: String,
    params: Option<Vec<Value>>,
) -> Resultado<Vec<Map<String, Value>>> {
    sesion.exigir()?;
    base.consultar(&sql, &params.unwrap_or_default())
}

#[tauri::command]
async fn transaccion(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    sentencias: Vec<Sentencia>,
) -> Resultado<Vec<ResultadoSentencia>> {
    let s = sesion.exigir()?;
    base.transaccion(&sentencias, s.rol, &s.usuario_id)
}

/// Transacción que autoriza un administrador con su clave (anulaciones). Corre con el rol y
/// a nombre del administrador, aunque la sesión sea de un cajero.
#[tauri::command]
async fn transaccion_autorizada(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    sentencias: Vec<Sentencia>,
    usuario: String,
    clave: String,
) -> Resultado<Vec<ResultadoSentencia>> {
    let s = sesion.exigir()?;
    let admin = sesion::autorizar_admin(&base, &s, &usuario, &clave)?;
    base.transaccion(&sentencias, Rol::Admin, &admin.usuario_id)
}

#[tauri::command]
async fn estado_base(base: State<'_, Base>, ruta: State<'_, RutaBase>) -> Resultado<EstadoBase> {
    base.estado(&ruta.0)
}

#[tauri::command]
async fn imprimir(sesion: State<'_, EstadoSesion>, trabajo: Trabajo) -> Resultado<usize> {
    sesion.exigir()?;
    impresion::imprimir(&trabajo)
}

// ---------- Sesión y usuarios ----------

#[tauri::command]
async fn hay_usuarios(base: State<'_, Base>) -> Resultado<bool> {
    sesion::hay_usuarios(&base)
}

#[tauri::command]
async fn crear_primer_admin(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    usuario: NuevoUsuario,
) -> Resultado<Sesion> {
    let s = sesion::crear_primer_admin(&base, usuario)?;
    sesion.fijar(Some(s.clone()));
    Ok(s)
}

#[tauri::command]
async fn iniciar_sesion(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    usuario: String,
    clave: String,
) -> Resultado<Sesion> {
    let s = sesion::iniciar_sesion(&base, &usuario, &clave)?;
    sesion.fijar(Some(s.clone()));
    Ok(s)
}

#[tauri::command]
async fn cerrar_sesion(sesion: State<'_, EstadoSesion>) -> Resultado<()> {
    sesion.fijar(None);
    Ok(())
}

#[tauri::command]
async fn sesion_actual(sesion: State<'_, EstadoSesion>) -> Resultado<Option<Sesion>> {
    Ok(sesion.actual())
}

#[tauri::command]
async fn crear_usuario(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    usuario: NuevoUsuario,
) -> Resultado<Sesion> {
    let admin = sesion.exigir_admin()?;
    sesion::crear_usuario(&base, &admin, usuario)
}

#[tauri::command]
async fn actualizar_usuario(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    cambios: CambiosUsuario,
) -> Resultado<()> {
    let admin = sesion.exigir_admin()?;
    let propio = cambios.id == admin.usuario_id;
    let nombre = cambios.nombre.trim().to_string();
    sesion::actualizar_usuario(&base, &admin, cambios)?;
    // Si el administrador se cambió el nombre a sí mismo, la sesión lo refleja.
    if propio {
        sesion.fijar(Some(Sesion { nombre, ..admin }));
    }
    Ok(())
}

#[tauri::command]
async fn cambiar_clave(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    usuario_id: String,
    clave_actual: Option<String>,
    clave_nueva: String,
) -> Resultado<()> {
    let quien = sesion.exigir()?;
    sesion::cambiar_clave(
        &base,
        &quien,
        &usuario_id,
        clave_actual.as_deref(),
        &clave_nueva,
    )
}

#[tauri::command]
async fn listar_impresoras() -> Resultado<ImpresorasDisponibles> {
    Ok(impresion::transporte::listar())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // En Windows queda en %APPDATA%\co.placablanca.app, no en el escritorio.
            let carpeta = app
                .path()
                .app_data_dir()
                .map_err(|e| Error::Otro(format!("No se encontró la carpeta de datos: {e}")))?;
            let ruta = carpeta.join("placablanca.db");
            let base = Base::abrir(&ruta)?;
            app.manage(base);
            app.manage(RutaBase(ruta));
            app.manage(EstadoSesion::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            consultar,
            transaccion,
            transaccion_autorizada,
            estado_base,
            imprimir,
            listar_impresoras,
            hay_usuarios,
            crear_primer_admin,
            iniciar_sesion,
            cerrar_sesion,
            sesion_actual,
            crear_usuario,
            actualizar_usuario,
            cambiar_clave
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar PlacaBlanca");
}
