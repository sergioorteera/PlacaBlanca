pub mod escpos;
pub mod transporte;

use serde::Deserialize;

use crate::error::Resultado;
use escpos::{Linea, PaginaCodigos};
use transporte::Conexion;

/// Un trabajo de impresión completo, tal como lo arma TypeScript.
#[derive(Debug, Deserialize)]
pub struct Trabajo {
    pub conexion: Conexion,
    pub pagina_codigos: PaginaCodigos,
    pub numero_pagina_codigos: u8,
    pub lineas: Vec<Linea>,
}

pub fn imprimir(trabajo: &Trabajo) -> Resultado<usize> {
    let bytes = escpos::codificar(
        &trabajo.lineas,
        trabajo.pagina_codigos,
        trabajo.numero_pagina_codigos,
    );
    transporte::enviar(&trabajo.conexion, &bytes)?;
    Ok(bytes.len())
}
