//! Envía los bytes ESC/POS a la impresora por la conexión configurada.

use std::io::Write;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Resultado};

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Conexion {
    /// USB directo por el controlador `usbprint` de Windows, sin pasar por el spooler.
    Usb { ruta: String },
    /// Impresora Ethernet o Wi-Fi, normalmente en el puerto 9100.
    Red { host: String, puerto: u16 },
    /// Cola de impresión de Windows en modo RAW (respaldo para impresoras que solo funcionan con su driver).
    Spooler { nombre: String },
    /// Guarda los bytes en un archivo. Útil sin impresora o para soporte técnico.
    Archivo { ruta: String },
}

#[derive(Debug, Default, Serialize)]
pub struct ImpresorasDisponibles {
    pub usb: Vec<ImpresoraUsb>,
    pub spooler: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ImpresoraUsb {
    pub ruta: String,
    pub descripcion: String,
}

pub fn enviar(conexion: &Conexion, bytes: &[u8]) -> Resultado<()> {
    match conexion {
        Conexion::Red { host, puerto } => enviar_red(host, *puerto, bytes),
        Conexion::Archivo { ruta } => Ok(std::fs::write(ruta, bytes)?),
        Conexion::Usb { ruta } => enviar_usb(ruta, bytes),
        Conexion::Spooler { nombre } => enviar_spooler(nombre, bytes),
    }
}

fn enviar_red(host: &str, puerto: u16, bytes: &[u8]) -> Resultado<()> {
    // Un nombre como "localhost" puede resolver a IPv6 e IPv4: se prueba cada dirección.
    let mut ultimo_error = None;
    let mut conexion = None;
    for direccion in (host, puerto).to_socket_addrs()? {
        match TcpStream::connect_timeout(&direccion, Duration::from_secs(5)) {
            Ok(s) => {
                conexion = Some(s);
                break;
            }
            Err(e) => ultimo_error = Some(e),
        }
    }
    let mut s = conexion.ok_or_else(|| match ultimo_error {
        Some(e) => Error::Impresion(format!(
            "No hay conexión con la impresora en {host}:{puerto} ({e})"
        )),
        None => Error::Impresion(format!("No se encontró la dirección {host}:{puerto}")),
    })?;
    s.set_write_timeout(Some(Duration::from_secs(10)))?;
    s.write_all(bytes)?;
    s.flush()?;
    Ok(())
}

#[cfg(windows)]
fn enviar_usb(ruta: &str, bytes: &[u8]) -> Resultado<()> {
    use escpos::driver::{Driver, WindowsUsbPrintDriver};
    let driver = WindowsUsbPrintDriver::open(ruta)
        .map_err(|e| Error::Impresion(format!("No se pudo abrir la impresora USB: {e}")))?;
    driver
        .write(bytes)
        .and_then(|_| driver.flush())
        .map_err(|e| Error::Impresion(format!("La impresora USB no recibió los datos: {e}")))
}

#[cfg(not(windows))]
fn enviar_usb(_ruta: &str, _bytes: &[u8]) -> Resultado<()> {
    Err(Error::Impresion(
        "La conexión USB directa solo está disponible en Windows".into(),
    ))
}

#[cfg(windows)]
fn enviar_spooler(nombre: &str, bytes: &[u8]) -> Resultado<()> {
    windows::enviar_raw(nombre, bytes)
}

#[cfg(not(windows))]
fn enviar_spooler(_nombre: &str, _bytes: &[u8]) -> Resultado<()> {
    Err(Error::Impresion(
        "La cola de impresión de Windows solo está disponible en Windows".into(),
    ))
}

pub fn listar() -> ImpresorasDisponibles {
    #[cfg(windows)]
    {
        windows::listar()
    }
    #[cfg(not(windows))]
    {
        ImpresorasDisponibles::default()
    }
}

#[cfg(windows)]
mod windows {
    use super::{ImpresoraUsb, ImpresorasDisponibles};
    use crate::error::{Error, Resultado};
    use std::ptr;
    use windows_sys::Win32::Graphics::Printing::{
        ClosePrinter, DOC_INFO_1W, EndDocPrinter, EndPagePrinter, EnumPrintersW, OpenPrinterW,
        PRINTER_ENUM_CONNECTIONS, PRINTER_ENUM_LOCAL, PRINTER_HANDLE, PRINTER_INFO_4W,
        StartDocPrinterW, StartPagePrinter, WritePrinter,
    };

    fn ancho(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe fn leer(p: *const u16) -> String {
        if p.is_null() {
            return String::new();
        }
        let mut n = 0;
        unsafe {
            while *p.add(n) != 0 {
                n += 1;
            }
            String::from_utf16_lossy(std::slice::from_raw_parts(p, n))
        }
    }

    pub fn enviar_raw(nombre: &str, bytes: &[u8]) -> Resultado<()> {
        let nombre_w = ancho(nombre);
        let mut doc_w = ancho("PlacaBlanca");
        let mut tipo_w = ancho("RAW");
        let error = |paso: &str| {
            Error::Impresion(format!(
                "La cola de Windows rechazó la impresión ({paso}): {}",
                std::io::Error::last_os_error()
            ))
        };
        unsafe {
            let mut h = PRINTER_HANDLE::default();
            if OpenPrinterW(nombre_w.as_ptr(), &mut h, ptr::null()) == 0 {
                return Err(error("abrir"));
            }
            let doc = DOC_INFO_1W {
                pDocName: doc_w.as_mut_ptr(),
                pOutputFile: ptr::null_mut(),
                pDatatype: tipo_w.as_mut_ptr(),
            };
            let resultado = (|| {
                if StartDocPrinterW(h, 1, &doc) == 0 {
                    return Err(error("iniciar documento"));
                }
                let r = (|| {
                    if StartPagePrinter(h) == 0 {
                        return Err(error("iniciar página"));
                    }
                    let mut escritos = 0u32;
                    let ok =
                        WritePrinter(h, bytes.as_ptr().cast(), bytes.len() as u32, &mut escritos);
                    EndPagePrinter(h);
                    if ok == 0 || escritos as usize != bytes.len() {
                        return Err(error("enviar datos"));
                    }
                    Ok(())
                })();
                EndDocPrinter(h);
                r
            })();
            ClosePrinter(h);
            resultado
        }
    }

    fn listar_spooler() -> Vec<String> {
        let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        let mut necesario = 0u32;
        let mut cantidad = 0u32;
        unsafe {
            EnumPrintersW(
                flags,
                ptr::null(),
                4,
                ptr::null_mut(),
                0,
                &mut necesario,
                &mut cantidad,
            );
            if necesario == 0 {
                return Vec::new();
            }
            // Búfer alineado para PRINTER_INFO_4W.
            let mut buf = vec![0u64; (necesario as usize).div_ceil(8)];
            if EnumPrintersW(
                flags,
                ptr::null(),
                4,
                buf.as_mut_ptr().cast(),
                necesario,
                &mut necesario,
                &mut cantidad,
            ) == 0
            {
                return Vec::new();
            }
            let info = std::slice::from_raw_parts(
                buf.as_ptr().cast::<PRINTER_INFO_4W>(),
                cantidad as usize,
            );
            info.iter().map(|i| leer(i.pPrinterName)).collect()
        }
    }

    pub fn listar() -> ImpresorasDisponibles {
        let usb = escpos::driver::WindowsUsbPrintDriver::list()
            .unwrap_or_default()
            .into_iter()
            .map(|d| ImpresoraUsb {
                descripcion: match (d.vendor_id, d.product_id) {
                    (Some(v), Some(p)) => format!("USB VID {v:04X} PID {p:04X}"),
                    _ => "Impresora USB".to_string(),
                },
                ruta: d.device_path,
            })
            .collect();
        ImpresorasDisponibles {
            usb,
            spooler: listar_spooler(),
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::io::Read;
    use std::net::TcpListener;

    #[test]
    fn envia_por_red() {
        let escucha = TcpListener::bind("127.0.0.1:0").unwrap();
        let puerto = escucha.local_addr().unwrap().port();
        let hilo = std::thread::spawn(move || {
            let (mut s, _) = escucha.accept().unwrap();
            let mut recibido = Vec::new();
            s.read_to_end(&mut recibido).unwrap();
            recibido
        });
        enviar(
            &Conexion::Red {
                host: "127.0.0.1".into(),
                puerto,
            },
            b"\x1b@hola",
        )
        .unwrap();
        assert_eq!(hilo.join().unwrap(), b"\x1b@hola");
    }

    #[test]
    fn prueba_todas_las_direcciones_de_un_nombre() {
        // "localhost" suele resolver primero a ::1; la escucha solo está en IPv4.
        let escucha = TcpListener::bind("127.0.0.1:0").unwrap();
        let puerto = escucha.local_addr().unwrap().port();
        let hilo = std::thread::spawn(move || {
            let (mut s, _) = escucha.accept().unwrap();
            let mut recibido = Vec::new();
            s.read_to_end(&mut recibido).unwrap();
            recibido
        });
        enviar(
            &Conexion::Red {
                host: "localhost".into(),
                puerto,
            },
            b"ok",
        )
        .unwrap();
        assert_eq!(hilo.join().unwrap(), b"ok");
    }

    #[test]
    fn guarda_en_archivo() {
        let dir = tempfile::tempdir().unwrap();
        let ruta = dir.path().join("recibo.bin");
        enviar(
            &Conexion::Archivo {
                ruta: ruta.display().to_string(),
            },
            b"abc",
        )
        .unwrap();
        assert_eq!(std::fs::read(ruta).unwrap(), b"abc");
    }

    #[test]
    fn red_sin_impresora_da_error_claro() {
        // Puerto cerrado en localhost: falla de inmediato.
        let escucha = TcpListener::bind("127.0.0.1:0").unwrap();
        let puerto = escucha.local_addr().unwrap().port();
        drop(escucha);
        let e = enviar(
            &Conexion::Red {
                host: "127.0.0.1".into(),
                puerto,
            },
            b"x",
        )
        .unwrap_err();
        assert!(e.to_string().contains("No hay conexión con la impresora"));
    }
}
