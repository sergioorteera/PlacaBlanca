//! Capa nativa de PlacaBlanca. Solo hace lo que el navegador no puede:
//! escribir la base, imprimir y (en módulos siguientes) copias de seguridad y licencia.

mod copias;
mod db;
mod error;
mod exportar;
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
    base.transaccion_anulacion(&sentencias, &admin.usuario_id)
}

/// Carpeta de los archivos exportados: Descargas\PlacaBlanca.
fn carpeta_exportaciones(app: &tauri::AppHandle) -> Resultado<PathBuf> {
    let descargas = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .or_else(|_| app.path().home_dir())
        .map_err(|e| Error::Otro(format!("No se encontró la carpeta de descargas: {e}")))?;
    Ok(descargas.join("PlacaBlanca"))
}

/// Guarda un archivo exportado (Excel de contabilidad, solo administrador) y devuelve su ruta.
#[tauri::command]
async fn guardar_exportacion(
    app: tauri::AppHandle,
    sesion: State<'_, EstadoSesion>,
    nombre: String,
    contenido: Vec<u8>,
) -> Resultado<String> {
    let s = sesion.exigir()?;
    if s.rol != Rol::Admin {
        return Err(Error::Permiso(permisos::SOLO_ADMIN_MSG.into()));
    }
    let ruta = exportar::guardar(&carpeta_exportaciones(&app)?, &nombre, &contenido)?;
    Ok(ruta.display().to_string())
}

/// Abre con el programa del sistema (Excel) un archivo que la aplicación exportó.
#[tauri::command]
async fn abrir_exportacion(
    app: tauri::AppHandle,
    sesion: State<'_, EstadoSesion>,
    ruta: String,
) -> Resultado<()> {
    sesion.exigir()?;
    let ruta = exportar::ruta_exportada(&carpeta_exportaciones(&app)?, &ruta)?;
    use tauri_plugin_opener::OpenerExt;
    let texto = ruta.display().to_string();
    app.opener()
        .open_path(texto.clone(), None::<&str>)
        .map_err(|_| {
            Error::Otro(format!(
                "No se pudo abrir el archivo. Revise que el equipo tenga Excel u otro programa de hojas de cálculo, o ábralo desde {texto}"
            ))
        })
}

// ---------- Copias de seguridad ----------

/// Carpeta de la aplicación donde quedan las copias: %APPDATA%\co.placablanca.app\copias.
struct CarpetaCopias(PathBuf);

/// Carpeta adicional configurada por el administrador (USB o nube), si hay.
fn carpeta_extra(base: &Base) -> Resultado<Option<PathBuf>> {
    let texto: String = base.con(|c| {
        Ok(
            c.query_row("SELECT carpeta_copias FROM parqueadero LIMIT 1", [], |f| {
                f.get(0)
            })
            .unwrap_or_default(),
        )
    })?;
    let texto = texto.trim();
    Ok((!texto.is_empty()).then(|| PathBuf::from(texto)))
}

#[derive(serde::Serialize)]
struct CopiaHecha {
    ruta: String,
    /// Ruta de la copia en la carpeta adicional, si se pudo dejar ahí.
    extra: Option<String>,
    /// Por qué no quedó en la carpeta adicional (por ejemplo, la USB no está conectada).
    aviso: Option<String>,
}

fn copiar_a_extra(base: &Base, ruta: &std::path::Path) -> (Option<String>, Option<String>) {
    match carpeta_extra(base) {
        Ok(Some(extra)) => match copias::copiar_a(ruta, &extra) {
            Ok(d) => {
                // Allá también se conservan solo las más recientes.
                let _ = copias::rotar(&extra, copias::CONSERVAR);
                (Some(d.display().to_string()), None)
            }
            Err(e) => (None, Some(e.to_string())),
        },
        Ok(None) => (None, None),
        Err(e) => (None, Some(e.to_string())),
    }
}

#[tauri::command]
async fn crear_copia(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    carpeta: State<'_, CarpetaCopias>,
) -> Resultado<CopiaHecha> {
    let s = sesion.exigir_admin()?;
    let ruta = copias::crear(&base, &carpeta.0, "manual")?;
    sesion::auditar_accion(
        &base,
        "crear_copia",
        &s,
        serde_json::json!({ "ruta": ruta }),
    )?;
    let (extra, aviso) = copiar_a_extra(&base, &ruta);
    Ok(CopiaHecha {
        ruta: ruta.display().to_string(),
        extra,
        aviso,
    })
}

/// La llama la interfaz al iniciar sesión y al cerrar un turno: copia si la última es vieja.
#[tauri::command]
async fn copia_automatica(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    carpeta: State<'_, CarpetaCopias>,
) -> Resultado<Option<CopiaHecha>> {
    sesion.exigir()?;
    let ruta = match copias::automatica(&base, &carpeta.0)? {
        Some(ruta) => ruta,
        None => {
            // No tocaba copia nueva, pero si la última no alcanzó a quedar en la carpeta
            // adicional (la USB no estaba), se intenta de nuevo.
            let Some(ultima) = copias::listar(&carpeta.0)?.into_iter().next() else {
                return Ok(None);
            };
            match carpeta_extra(&base)? {
                Some(extra) if !extra.join(&ultima.nombre).exists() => PathBuf::from(ultima.ruta),
                _ => return Ok(None),
            }
        }
    };
    let (extra, aviso) = copiar_a_extra(&base, &ruta);
    Ok(Some(CopiaHecha {
        ruta: ruta.display().to_string(),
        extra,
        aviso,
    }))
}

#[tauri::command]
async fn listar_copias(
    sesion: State<'_, EstadoSesion>,
    carpeta: State<'_, CarpetaCopias>,
) -> Resultado<Vec<copias::Copia>> {
    sesion.exigir_admin()?;
    copias::listar(&carpeta.0)
}

/// Reemplaza la base por una copia (de la lista o un archivo elegido, por ejemplo de una USB).
/// Antes guarda una copia de lo que hay. Cierra la sesión: los usuarios pueden haber cambiado.
#[tauri::command]
async fn restaurar_copia(
    base: State<'_, Base>,
    sesion: State<'_, EstadoSesion>,
    carpeta: State<'_, CarpetaCopias>,
    actual: State<'_, RutaBase>,
    ruta: String,
) -> Resultado<String> {
    let s = sesion.exigir_admin()?;
    if dunce::canonicalize(&ruta).ok() == dunce::canonicalize(&actual.0).ok() {
        return Err(Error::Otro(
            "Ese archivo es la base que está en uso, no una copia".into(),
        ));
    }
    let respaldo = copias::restaurar(&base, std::path::Path::new(&ruta), &carpeta.0)?;
    // La base ya cambió: la sesión se cierra pase lo que pase con la auditoría.
    sesion.fijar(None);
    let _ = sesion::auditar_accion(
        &base,
        "restaurar_copia",
        &s,
        serde_json::json!({ "origen": ruta, "respaldo": respaldo }),
    );
    Ok(respaldo.display().to_string())
}

#[tauri::command]
async fn abrir_carpeta_copias(
    app: tauri::AppHandle,
    sesion: State<'_, EstadoSesion>,
    carpeta: State<'_, CarpetaCopias>,
) -> Resultado<()> {
    sesion.exigir_admin()?;
    std::fs::create_dir_all(&carpeta.0)?;
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(carpeta.0.display().to_string(), None::<&str>)
        .map_err(|_| {
            Error::Otro(format!(
                "No se pudo abrir la carpeta {}",
                carpeta.0.display()
            ))
        })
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
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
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
            app.manage(CarpetaCopias(carpeta.join("copias")));
            app.manage(EstadoSesion::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            consultar,
            transaccion,
            guardar_exportacion,
            abrir_exportacion,
            crear_copia,
            copia_automatica,
            listar_copias,
            restaurar_copia,
            abrir_carpeta_copias,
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
