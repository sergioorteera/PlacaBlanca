//! Capa nativa de PlacaBlanca. Solo hace lo que el navegador no puede:
//! escribir la base, imprimir y (en módulos siguientes) copias de seguridad y licencia.

mod db;
mod error;
mod impresion;

use std::path::PathBuf;

use serde_json::{Map, Value};
use tauri::{Manager, State};

use db::{Base, EstadoBase, ResultadoSentencia, Sentencia};
use error::{Error, Resultado};
use impresion::Trabajo;
use impresion::transporte::ImpresorasDisponibles;

struct RutaBase(PathBuf);

#[tauri::command]
async fn consultar(
    base: State<'_, Base>,
    sql: String,
    params: Option<Vec<Value>>,
) -> Resultado<Vec<Map<String, Value>>> {
    base.consultar(&sql, &params.unwrap_or_default())
}

#[tauri::command]
async fn transaccion(
    base: State<'_, Base>,
    sentencias: Vec<Sentencia>,
) -> Resultado<Vec<ResultadoSentencia>> {
    base.transaccion(&sentencias)
}

#[tauri::command]
async fn estado_base(base: State<'_, Base>, ruta: State<'_, RutaBase>) -> Resultado<EstadoBase> {
    base.estado(&ruta.0)
}

#[tauri::command]
async fn imprimir(trabajo: Trabajo) -> Resultado<usize> {
    impresion::imprimir(&trabajo)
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
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            consultar,
            transaccion,
            estado_base,
            imprimir,
            listar_impresoras
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar PlacaBlanca");
}
