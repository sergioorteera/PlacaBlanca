//! Archivos que exporta la aplicación (Excel de contabilidad). Se guardan en la carpeta
//! Descargas, en una subcarpeta PlacaBlanca, con un nombre seguro que nunca sobrescribe.

use std::fs;
use std::path::{Path, PathBuf};

use crate::error::{Error, Resultado};

const EXTENSIONES: &[&str] = &["xlsx"];
/// Tope del tamaño de un archivo exportado (protege la memoria si llega algo inesperado).
pub const TAMANO_MAXIMO: usize = 50 * 1024 * 1024;

/// Deja solo letras, números, guion, guion bajo y punto, y exige una extensión permitida.
pub fn nombre_seguro(nombre: &str) -> Resultado<String> {
    let limpio: String = nombre
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.') {
                c
            } else {
                '-'
            }
        })
        .collect();
    let limpio = limpio.trim_matches(|c| c == '.' || c == '-').to_string();
    let extension = Path::new(&limpio)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase);
    match extension {
        Some(e) if EXTENSIONES.contains(&e.as_str()) && limpio.len() <= 120 => Ok(limpio),
        _ => Err(Error::Otro("Nombre de archivo no permitido".into())),
    }
}

/// Primera ruta libre: reporte.xlsx, reporte (2).xlsx, reporte (3).xlsx...
pub fn ruta_libre(carpeta: &Path, nombre: &str) -> PathBuf {
    let ruta = carpeta.join(nombre);
    if !ruta.exists() {
        return ruta;
    }
    let p = Path::new(nombre);
    let base = p.file_stem().and_then(|s| s.to_str()).unwrap_or("archivo");
    let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("");
    (2..)
        .map(|i| carpeta.join(format!("{base} ({i}).{ext}")))
        .find(|r| !r.exists())
        .expect("siempre hay un número libre")
}

/// Guarda el contenido en `carpeta` y devuelve la ruta final.
pub fn guardar(carpeta: &Path, nombre: &str, contenido: &[u8]) -> Resultado<PathBuf> {
    if contenido.is_empty() || contenido.len() > TAMANO_MAXIMO {
        return Err(Error::Otro(
            "El archivo está vacío o es demasiado grande".into(),
        ));
    }
    let nombre = nombre_seguro(nombre)?;
    fs::create_dir_all(carpeta)?;
    let ruta = ruta_libre(carpeta, &nombre);
    // create_new: si otro proceso creó el mismo archivo entre tanto, no se sobrescribe.
    let mut archivo = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&ruta)?;
    std::io::Write::write_all(&mut archivo, contenido)?;
    Ok(ruta)
}

/// Solo se abren archivos exportados por la aplicación: dentro de la carpeta y con extensión permitida.
pub fn ruta_exportada(carpeta: &Path, ruta: &str) -> Resultado<PathBuf> {
    let negar =
        || Error::Permiso("Solo se pueden abrir archivos exportados por PlacaBlanca".into());
    // dunce: en Windows evita las rutas \\?\C:\... que el explorador no abre.
    let ruta = dunce::canonicalize(ruta).map_err(|_| negar())?;
    let carpeta = dunce::canonicalize(carpeta).map_err(|_| negar())?;
    let extension_ok = ruta
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| EXTENSIONES.contains(&e.to_ascii_lowercase().as_str()));
    if ruta.starts_with(&carpeta) && extension_ok && ruta.is_file() {
        Ok(ruta)
    } else {
        Err(negar())
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn limpia_nombres_y_exige_xlsx() {
        assert_eq!(
            nombre_seguro("La 5ta: contabilidad 2026-12.xlsx").unwrap(),
            "La-5ta--contabilidad-2026-12.xlsx"
        );
        assert!(nombre_seguro("../../evil.exe").is_err());
        assert!(nombre_seguro("reporte").is_err());
        assert_eq!(nombre_seguro("../a.xlsx").unwrap(), "a.xlsx");
    }

    #[test]
    fn no_sobrescribe_y_solo_abre_lo_exportado() {
        let dir = std::env::temp_dir().join(format!("placablanca-exp-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let a = guardar(&dir, "r.xlsx", b"uno").unwrap();
        let b = guardar(&dir, "r.xlsx", b"dos").unwrap();
        assert_eq!(a.file_name().unwrap(), "r.xlsx");
        assert_eq!(b.file_name().unwrap(), "r (2).xlsx");
        assert_eq!(fs::read(&a).unwrap(), b"uno");
        assert!(ruta_exportada(&dir, a.to_str().unwrap()).is_ok());
        let fuera = std::env::temp_dir().join("placablanca-fuera.xlsx");
        fs::write(&fuera, b"x").unwrap();
        assert!(ruta_exportada(&dir, fuera.to_str().unwrap()).is_err());
        let _ = fs::remove_file(fuera);
        let _ = fs::remove_dir_all(&dir);
    }
}
