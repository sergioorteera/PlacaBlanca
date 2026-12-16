//! Copias de seguridad de la base. Se hacen con la API de copia en línea de SQLite (no se
//! detiene la operación), se verifican y se rotan. Restaurar guarda antes una copia de lo
//! que hay, revisa que el archivo sea una base de PlacaBlanca sana y aplica las migraciones
//! que le falten.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use rusqlite::{Connection, MAIN_DB, OpenFlags};
use serde::Serialize;

use crate::db::{self, Base, MIGRACIONES};
use crate::error::{Error, Resultado};

const PREFIJO: &str = "placablanca-";
const EXTENSION: &str = "db";
/// Copias automáticas que se conservan en la carpeta de la aplicación.
pub const CONSERVAR: usize = 30;
/// Una copia automática se hace si la última tiene más de este tiempo.
pub const CADA: Duration = Duration::from_secs(20 * 60 * 60);

/// Una sola copia, rotación o restauración a la vez: al iniciar sesión y al cerrar un turno se
/// pueden pedir dos copias en el mismo segundo y usarían el mismo archivo temporal.
static CANDADO: Mutex<()> = Mutex::new(());

fn candado() -> MutexGuard<'static, ()> {
    CANDADO.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Debug, Serialize)]
pub struct Copia {
    pub nombre: String,
    pub ruta: String,
    pub bytes: u64,
    /// Milisegundos desde 1970 (la interfaz la muestra en hora local).
    pub fecha_ms: u64,
}

fn es_copia(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()) == Some(EXTENSION)
        && p.file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.starts_with(PREFIJO))
}

fn milis(t: SystemTime) -> u64 {
    t.duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Copias de la carpeta, la más reciente primero.
pub fn listar(carpeta: &Path) -> Resultado<Vec<Copia>> {
    if !carpeta.exists() {
        return Ok(vec![]);
    }
    let mut copias = vec![];
    for entrada in fs::read_dir(carpeta)? {
        let ruta = entrada?.path();
        if !ruta.is_file() || !es_copia(&ruta) {
            continue;
        }
        let meta = fs::metadata(&ruta)?;
        copias.push(Copia {
            nombre: ruta
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default()
                .to_string(),
            ruta: ruta.display().to_string(),
            bytes: meta.len(),
            fecha_ms: milis(meta.modified().unwrap_or(SystemTime::UNIX_EPOCH)),
        });
    }
    copias.sort_by(|a, b| b.fecha_ms.cmp(&a.fecha_ms).then(b.nombre.cmp(&a.nombre)));
    Ok(copias)
}

/// Copia la base a `carpeta` con la fecha y hora en el nombre, y la verifica.
pub fn crear(base: &Base, carpeta: &Path, etiqueta: &str) -> Resultado<PathBuf> {
    let _candado = candado();
    crear_sin_candado(base, carpeta, etiqueta)
}

fn crear_sin_candado(base: &Base, carpeta: &Path, etiqueta: &str) -> Resultado<PathBuf> {
    fs::create_dir_all(carpeta)?;
    let ahora = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let etiqueta: String = etiqueta
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .collect();
    let mut nombre = format!("{PREFIJO}{ahora}");
    if !etiqueta.is_empty() {
        nombre.push('-');
        nombre.push_str(&etiqueta);
    }
    let mut ruta = carpeta.join(format!("{nombre}.{EXTENSION}"));
    let mut i = 2;
    while ruta.exists() {
        ruta = carpeta.join(format!("{nombre}-{i}.{EXTENSION}"));
        i += 1;
    }
    let temporal = ruta.with_extension("tmp");
    base.con(|c| {
        c.backup(MAIN_DB, &temporal, None::<fn(rusqlite::backup::Progress)>)?;
        Ok(())
    })?;
    // La copia hereda el modo WAL de la base; en modo normal queda en un solo archivo, sin
    // los -wal y -shm al lado, y se puede llevar a una USB tal cual.
    Connection::open(&temporal)?
        .pragma_update_and_check(None, "journal_mode", "DELETE", |_| Ok(()))?;
    // Solo queda con su nombre final si se puede abrir y está sana.
    if let Err(e) = verificar(&temporal) {
        let _ = fs::remove_file(&temporal);
        return Err(e);
    }
    fs::rename(&temporal, &ruta)?;
    Ok(ruta)
}

/// Revisa que el archivo sea una base de PlacaBlanca sana y que esta versión la entienda.
/// Devuelve las migraciones que tiene.
pub fn verificar(ruta: &Path) -> Resultado<Vec<String>> {
    let invalido = |detalle: &str| {
        Error::Otro(format!(
            "El archivo no es una copia válida de PlacaBlanca: {detalle}"
        ))
    };
    let c = Connection::open_with_flags(
        ruta,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|_| invalido("no se pudo abrir"))?;
    let estado: String = c
        .query_row("PRAGMA quick_check", [], |f| f.get(0))
        .map_err(|_| invalido("no es una base de datos"))?;
    if estado != "ok" {
        return Err(invalido("el archivo está dañado"));
    }
    let migraciones = c
        .prepare("SELECT nombre FROM schema_migraciones ORDER BY nombre")
        .and_then(|mut s| {
            s.query_map([], |f| f.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()
        })
        .map_err(|_| invalido("no tiene las tablas de PlacaBlanca"))?;
    if migraciones.is_empty() {
        return Err(invalido("no tiene las tablas de PlacaBlanca"));
    }
    if let Some(desconocida) = migraciones
        .iter()
        .find(|m| !MIGRACIONES.iter().any(|(n, _)| n == m))
    {
        return Err(Error::Otro(format!(
            "La copia es de una versión más nueva de PlacaBlanca ({desconocida}). Actualice el programa antes de restaurarla."
        )));
    }
    Ok(migraciones)
}

/// Borra las copias más viejas y deja las `conservar` más recientes.
pub fn rotar(carpeta: &Path, conservar: usize) -> Resultado<()> {
    for vieja in listar(carpeta)?.into_iter().skip(conservar) {
        let _ = fs::remove_file(vieja.ruta);
    }
    Ok(())
}

/// Copia del día: solo si la última tiene más de `CADA`. Devuelve la ruta si hizo una.
pub fn automatica(base: &Base, carpeta: &Path) -> Resultado<Option<PathBuf>> {
    let _candado = candado();
    let ultima = listar(carpeta)?.into_iter().next();
    let reciente = ultima.is_some_and(|u| {
        milis(SystemTime::now()).saturating_sub(u.fecha_ms) < CADA.as_millis() as u64
    });
    if reciente {
        return Ok(None);
    }
    let ruta = crear_sin_candado(base, carpeta, "")?;
    rotar(carpeta, CONSERVAR)?;
    Ok(Some(ruta))
}

/// Copia un archivo de copia a otra carpeta (USB, carpeta sincronizada con la nube).
pub fn copiar_a(copia: &Path, carpeta: &Path) -> Resultado<PathBuf> {
    if !carpeta.is_dir() {
        return Err(Error::Otro(format!(
            "No se encontró la carpeta {}. ¿Está conectada la memoria USB?",
            carpeta.display()
        )));
    }
    let destino = carpeta.join(copia.file_name().unwrap_or_default());
    if let (Ok(a), Ok(b)) = (dunce::canonicalize(copia), dunce::canonicalize(&destino))
        && a == b
    {
        return Err(Error::Otro(
            "La carpeta adicional es la misma carpeta de copias del programa. Elija una memoria USB o una carpeta de la nube.".into(),
        ));
    }
    fs::copy(copia, &destino)?;
    Ok(destino)
}

/// Tablas, vistas, índices y disparadores con su SQL: lo que protege los datos.
fn esquema(c: &Connection) -> Resultado<Vec<(String, String, String)>> {
    let mut s = c.prepare(
        "SELECT type, name, coalesce(sql, '') FROM sqlite_master
         WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
    )?;
    let filas = s
        .query_map([], |f| Ok((f.get(0)?, f.get(1)?, f.get(2)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(filas)
}

/// Reemplaza la base actual por la copia. Antes guarda una copia de lo que hay en `carpeta`.
/// Si la copia, ya migrada, no queda con el mismo esquema que esta versión (por ejemplo, le
/// quitaron disparadores) o falla una migración, se vuelve a lo que había.
pub fn restaurar(base: &Base, origen: &Path, carpeta: &Path) -> Resultado<PathBuf> {
    let _candado = candado();
    verificar(origen)?;
    let respaldo = crear_sin_candado(base, carpeta, "antes-de-restaurar")?;
    base.con(|c| {
        let esperado = esquema(c)?;
        c.restore(MAIN_DB, origen, None::<fn(rusqlite::backup::Progress)>)?;
        let resultado = db::migrar(c).and_then(|_| {
            if esquema(c)? == esperado {
                Ok(())
            } else {
                Err(Error::Otro(
                    "La copia está incompleta o fue modificada: no coincide con la estructura de PlacaBlanca".into(),
                ))
            }
        });
        if let Err(e) = resultado {
            c.restore(MAIN_DB, &respaldo, None::<fn(rusqlite::backup::Progress)>)?;
            return Err(Error::Otro(format!("No se restauró la copia. {e}")));
        }
        Ok(())
    })?;
    Ok(respaldo)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn contar_usuarios(base: &Base) -> i64 {
        base.con(|c| Ok(c.query_row("SELECT count(*) FROM usuarios", [], |f| f.get(0))?))
            .unwrap()
    }

    #[test]
    fn crea_verifica_rota_y_restaura() {
        let dir = tempfile::tempdir().unwrap();
        let base = Base::abrir(&dir.path().join("p.db")).unwrap();
        let copias = dir.path().join("copias");
        base.con(|c| {
            c.execute(
                "INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES ('a', 'Ana', 'ana', 'x', 'admin', 'x')",
                [],
            )?;
            Ok(())
        })
        .unwrap();
        let copia = crear(&base, &copias, "").unwrap();
        assert!(verificar(&copia).unwrap().len() == MIGRACIONES.len());
        // Un solo archivo: sin -wal ni -shm al lado.
        let archivos: Vec<_> = fs::read_dir(&copias).unwrap().collect();
        assert_eq!(archivos.len(), 1);

        // Después de la copia entra otro usuario; al restaurar desaparece.
        base.con(|c| {
            c.execute(
                "INSERT INTO usuarios (id, nombre, usuario, hash_clave, rol, creado_en) VALUES ('b', 'Beto', 'beto', 'x', 'cajero', 'x')",
                [],
            )?;
            Ok(())
        })
        .unwrap();
        assert_eq!(contar_usuarios(&base), 2);
        let respaldo = restaurar(&base, &copia, &copias).unwrap();
        assert_eq!(contar_usuarios(&base), 1);
        assert!(respaldo.to_string_lossy().contains("antes-de-restaurar"));
        assert_eq!(listar(&copias).unwrap().len(), 2);

        // La automática no repite si la última es reciente.
        assert!(automatica(&base, &copias).unwrap().is_none());
        rotar(&copias, 1).unwrap();
        assert_eq!(listar(&copias).unwrap().len(), 1);
    }

    #[test]
    fn no_copia_un_archivo_sobre_si_mismo() {
        let dir = tempfile::tempdir().unwrap();
        let copia = dir.path().join("placablanca-1.db");
        fs::write(&copia, b"datos").unwrap();
        assert!(copiar_a(&copia, dir.path()).is_err());
        assert_eq!(fs::read(&copia).unwrap(), b"datos");
        let otra = tempfile::tempdir().unwrap();
        assert!(copiar_a(&copia, otra.path()).is_ok());
    }

    #[test]
    fn rechaza_archivos_que_no_son_copias() {
        let dir = tempfile::tempdir().unwrap();
        let basura = dir.path().join("x.db");
        fs::write(&basura, b"esto no es sqlite").unwrap();
        assert!(verificar(&basura).is_err());
        let otra = dir.path().join("otra.db");
        Connection::open(&otra)
            .unwrap()
            .execute_batch("CREATE TABLE t (a)")
            .unwrap();
        assert!(verificar(&otra).unwrap_err().to_string().contains("tablas"));
        let nueva = dir.path().join("nueva.db");
        let c = Connection::open(&nueva).unwrap();
        c.execute_batch(
            "CREATE TABLE schema_migraciones (nombre TEXT); INSERT INTO schema_migraciones VALUES ('9999_futuro');",
        )
        .unwrap();
        drop(c);
        assert!(
            verificar(&nueva)
                .unwrap_err()
                .to_string()
                .contains("más nueva")
        );
    }

    #[test]
    fn rechaza_copias_sin_las_protecciones_y_deja_todo_como_estaba() {
        let dir = tempfile::tempdir().unwrap();
        let base = Base::abrir(&dir.path().join("p.db")).unwrap();
        let copias = dir.path().join("copias");
        let copia = crear(&base, &copias, "").unwrap();
        // Alguien le quita un disparador a la copia.
        Connection::open(&copia)
            .unwrap()
            .execute_batch("DROP TRIGGER anulaciones_inmutables")
            .unwrap();
        let e = restaurar(&base, &copia, &copias).unwrap_err().to_string();
        assert!(e.contains("modificada"), "{e}");
        let sigue: i64 = base
            .con(|c| {
                Ok(c.query_row(
                    "SELECT count(*) FROM sqlite_master WHERE name = 'anulaciones_inmutables'",
                    [],
                    |f| f.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(sigue, 1);
    }
}
