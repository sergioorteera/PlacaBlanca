//! Traduce la lista de líneas que arma TypeScript a bytes ESC/POS.
//! Rust no decide el diseño del recibo: solo codifica.

use serde::Deserialize;

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Alineacion {
    #[default]
    Izquierda,
    Centro,
    Derecha,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
pub enum PaginaCodigos {
    PC850,
    WPC1252,
}

/// Una instrucción del documento a imprimir.
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Linea {
    Texto {
        texto: String,
        #[serde(default)]
        negrita: bool,
        /// 1 = normal, 2 = doble ancho y alto.
        #[serde(default = "uno")]
        tamano: u8,
        #[serde(default)]
        alineacion: Alineacion,
    },
    /// Código de barras CODE128 (juego B).
    Barras {
        datos: String,
        #[serde(default)]
        alineacion: Alineacion,
    },
    Qr {
        datos: String,
        /// Tamaño del módulo, 1 a 16.
        #[serde(default = "seis")]
        tamano: u8,
        #[serde(default)]
        alineacion: Alineacion,
    },
    Avanzar {
        lineas: u8,
    },
    Corte,
}

fn uno() -> u8 {
    1
}
fn seis() -> u8 {
    6
}

const ESC: u8 = 0x1B;
const GS: u8 = 0x1D;
const LF: u8 = 0x0A;

/// Codifica un documento completo.
/// `numero_pagina` es el número que la impresora usa para la página de códigos
/// (ESC t n); cada marca lo numera distinto, por eso viene de la configuración.
pub fn codificar(lineas: &[Linea], pagina: PaginaCodigos, numero_pagina: u8) -> Vec<u8> {
    let mut b = Vec::with_capacity(1024);
    b.extend_from_slice(&[ESC, b'@']); // inicializar
    b.extend_from_slice(&[ESC, b't', numero_pagina]);
    for linea in lineas {
        match linea {
            Linea::Texto {
                texto,
                negrita,
                tamano,
                alineacion,
            } => {
                alinear(&mut b, *alineacion);
                b.extend_from_slice(&[ESC, b'E', u8::from(*negrita)]);
                let t = (*tamano).clamp(1, 8) - 1;
                b.extend_from_slice(&[GS, b'!', (t << 4) | t]);
                b.extend(codificar_texto(texto, pagina));
                b.push(LF);
                // Volver a normal para que el estilo no se filtre a la siguiente línea.
                b.extend_from_slice(&[ESC, b'E', 0, GS, b'!', 0]);
            }
            Linea::Barras { datos, alineacion } => {
                alinear(&mut b, *alineacion);
                let datos = datos_code128(datos);
                b.extend_from_slice(&[GS, b'h', 80]); // alto en puntos
                b.extend_from_slice(&[GS, b'w', 2]); // ancho del módulo
                b.extend_from_slice(&[GS, b'H', 2]); // texto legible debajo
                b.extend_from_slice(&[GS, b'k', 73, (datos.len() + 2) as u8, b'{', b'B']);
                b.extend_from_slice(&datos);
                b.push(LF);
            }
            Linea::Qr {
                datos,
                tamano,
                alineacion,
            } => {
                alinear(&mut b, *alineacion);
                let datos = datos.as_bytes();
                // Modelo 2
                b.extend_from_slice(&[GS, b'(', b'k', 4, 0, 49, 65, 50, 0]);
                // Tamaño del módulo
                b.extend_from_slice(&[GS, b'(', b'k', 3, 0, 49, 67, (*tamano).clamp(1, 16)]);
                // Corrección de errores M
                b.extend_from_slice(&[GS, b'(', b'k', 3, 0, 49, 69, 49]);
                // Guardar datos
                let largo = datos.len() + 3;
                b.extend_from_slice(&[
                    GS,
                    b'(',
                    b'k',
                    (largo & 0xFF) as u8,
                    (largo >> 8) as u8,
                    49,
                    80,
                    48,
                ]);
                b.extend_from_slice(datos);
                // Imprimir
                b.extend_from_slice(&[GS, b'(', b'k', 3, 0, 49, 81, 48]);
                b.push(LF);
            }
            Linea::Avanzar { lineas } => b.extend_from_slice(&[ESC, b'd', *lineas]),
            Linea::Corte => b.extend_from_slice(&[GS, b'V', 66, 3]), // avanza y corta parcial
        }
    }
    alinear(&mut b, Alineacion::Izquierda);
    b
}

/// Máximo de bytes de datos en un CODE128 (el largo va en un byte e incluye "{B").
pub const MAXIMO_CODE128: usize = 253;

/// Deja solo caracteres imprimibles del juego B, duplica '{' (que en CODE128 es el escape
/// de cambio de juego) y recorta para que el largo quepa en un byte.
fn datos_code128(datos: &str) -> Vec<u8> {
    let mut salida = Vec::with_capacity(datos.len());
    for c in datos.bytes().filter(|c| (0x20..0x7F).contains(c)) {
        let necesario = if c == b'{' { 2 } else { 1 };
        if salida.len() + necesario > MAXIMO_CODE128 {
            break;
        }
        salida.push(c);
        if c == b'{' {
            salida.push(b'{');
        }
    }
    salida
}

fn alinear(b: &mut Vec<u8>, a: Alineacion) {
    let n = match a {
        Alineacion::Izquierda => 0,
        Alineacion::Centro => 1,
        Alineacion::Derecha => 2,
    };
    b.extend_from_slice(&[ESC, b'a', n]);
}

/// Pasa el texto a la página de códigos de la impresora. Lo que no exista se cambia por '?'.
pub fn codificar_texto(texto: &str, pagina: PaginaCodigos) -> Vec<u8> {
    texto
        .chars()
        .map(|c| {
            if (c as u32) < 0x80 {
                return c as u8;
            }
            match pagina {
                PaginaCodigos::WPC1252 => a_1252(c),
                PaginaCodigos::PC850 => a_850(c),
            }
            .unwrap_or(b'?')
        })
        .collect()
}

fn a_1252(c: char) -> Option<u8> {
    let cp = c as u32;
    if (0xA0..=0xFF).contains(&cp) {
        return Some(cp as u8);
    }
    match c {
        '€' => Some(0x80),
        '‘' => Some(0x91),
        '’' => Some(0x92),
        '“' => Some(0x93),
        '”' => Some(0x94),
        '•' => Some(0x95),
        '–' => Some(0x96),
        '—' => Some(0x97),
        _ => None,
    }
}

fn a_850(c: char) -> Option<u8> {
    Some(match c {
        'Ç' => 0x80,
        'ü' => 0x81,
        'é' => 0x82,
        'â' => 0x83,
        'ä' => 0x84,
        'à' => 0x85,
        'ç' => 0x87,
        'ê' => 0x88,
        'ë' => 0x89,
        'è' => 0x8A,
        'ï' => 0x8B,
        'î' => 0x8C,
        'ì' => 0x8D,
        'Ä' => 0x8E,
        'É' => 0x90,
        'ô' => 0x93,
        'ö' => 0x94,
        'ò' => 0x95,
        'û' => 0x96,
        'ù' => 0x97,
        'Ö' => 0x99,
        'Ü' => 0x9A,
        'á' => 0xA0,
        'í' => 0xA1,
        'ó' => 0xA2,
        'ú' => 0xA3,
        'ñ' => 0xA4,
        'Ñ' => 0xA5,
        'ª' => 0xA6,
        'º' => 0xA7,
        '¿' => 0xA8,
        '¡' => 0xAD,
        'Á' => 0xB5,
        'Â' => 0xB6,
        'À' => 0xB7,
        '©' => 0xB8,
        'Ê' => 0xD2,
        'Ë' => 0xD3,
        'È' => 0xD4,
        'Í' => 0xD6,
        'Î' => 0xD7,
        'Ï' => 0xD8,
        'Ó' => 0xE0,
        'Ô' => 0xE2,
        'Ò' => 0xE3,
        'Ú' => 0xE9,
        'Û' => 0xEA,
        'Ù' => 0xEB,
        '°' => 0xF8,
        '·' => 0xFA,
        _ => return None,
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn tildes_y_enie_en_pc850() {
        assert_eq!(
            codificar_texto("Año Señor café", PaginaCodigos::PC850),
            b"A\xA4o Se\xA4or caf\x82".to_vec()
        );
        assert_eq!(
            codificar_texto("¿Ú?", PaginaCodigos::PC850),
            vec![0xA8, 0xE9, b'?']
        );
    }

    #[test]
    fn tildes_y_enie_en_1252() {
        assert_eq!(
            codificar_texto("ñÑé", PaginaCodigos::WPC1252),
            vec![0xF1, 0xD1, 0xE9]
        );
        assert_eq!(codificar_texto("漢", PaginaCodigos::WPC1252), vec![b'?']);
    }

    #[test]
    fn documento_empieza_con_init_y_pagina() {
        let b = codificar(&[Linea::Corte], PaginaCodigos::PC850, 2);
        assert_eq!(&b[..5], &[ESC, b'@', ESC, b't', 2]);
        assert!(b.windows(4).any(|w| w == [GS, b'V', 66, 3]));
    }

    #[test]
    fn texto_con_estilo_se_reinicia() {
        let b = codificar(
            &[Linea::Texto {
                texto: "PLACA".into(),
                negrita: true,
                tamano: 2,
                alineacion: Alineacion::Centro,
            }],
            PaginaCodigos::PC850,
            2,
        );
        let esperado: Vec<u8> = [
            &[ESC, b'a', 1, ESC, b'E', 1, GS, b'!', 0x11][..],
            b"PLACA\n",
            &[ESC, b'E', 0, GS, b'!', 0],
        ]
        .concat();
        assert!(b.windows(esperado.len()).any(|w| w == esperado.as_slice()));
    }

    #[test]
    fn code128_lleva_largo_y_juego_b() {
        let b = codificar(
            &[Linea::Barras {
                datos: "T000123".into(),
                alineacion: Alineacion::Centro,
            }],
            PaginaCodigos::PC850,
            2,
        );
        let esperado: Vec<u8> = [&[GS, b'k', 73, 9, b'{', b'B'][..], b"T000123"].concat();
        assert!(b.windows(esperado.len()).any(|w| w == esperado.as_slice()));
    }

    #[test]
    fn code128_escapa_llave_y_limita_largo() {
        assert_eq!(datos_code128("A{B"), b"A{{B".to_vec());
        let largo = datos_code128(&"X".repeat(400));
        assert_eq!(largo.len(), MAXIMO_CODE128);
        let b = codificar(
            &[Linea::Barras {
                datos: "X".repeat(400),
                alineacion: Alineacion::Centro,
            }],
            PaginaCodigos::PC850,
            2,
        );
        assert!(b.windows(4).any(|w| w == [GS, b'k', 73, 255]));
    }

    #[test]
    fn qr_guarda_largo_correcto() {
        let b = codificar(
            &[Linea::Qr {
                datos: "ABC".into(),
                tamano: 6,
                alineacion: Alineacion::Centro,
            }],
            PaginaCodigos::PC850,
            2,
        );
        let esperado = [GS, b'(', b'k', 6, 0, 49, 80, 48, b'A', b'B', b'C'];
        assert!(b.windows(esperado.len()).any(|w| w == esperado));
    }

    #[test]
    fn lee_lineas_desde_json() {
        let json = r#"[
          {"tipo":"texto","texto":"Hola","negrita":true,"alineacion":"centro"},
          {"tipo":"barras","datos":"T1"},
          {"tipo":"qr","datos":"x"},
          {"tipo":"avanzar","lineas":3},
          {"tipo":"corte"}
        ]"#;
        let lineas: Vec<Linea> = serde_json::from_str(json).unwrap();
        assert_eq!(lineas.len(), 5);
        assert_eq!(
            lineas[0],
            Linea::Texto {
                texto: "Hola".into(),
                negrita: true,
                tamano: 1,
                alineacion: Alineacion::Centro
            }
        );
    }
}
