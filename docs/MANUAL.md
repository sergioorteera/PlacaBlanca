# Manual de PlacaBlanca

PlacaBlanca registra las entradas y salidas de vehículos, cobra según las tarifas del
parqueadero, imprime tiquetes y recibos, vende mensualidades, cuadra la caja de cada turno y
lleva los ingresos y gastos del negocio.

Hay dos tipos de usuario:

- **Cajero**: abre su turno, registra entradas y salidas, cobra, vende mensualidades y cierra
  su turno.
- **Administrador**: además configura el parqueadero, crea usuarios, autoriza anulaciones, ve
  los cierres de caja y la contabilidad, y maneja las copias de seguridad.

## 1. Primera vez

1. Abra PlacaBlanca. La primera pantalla pide crear el **usuario administrador**: nombre,
   usuario y clave. Guarde bien esa clave.
2. El **asistente de primer uso** pide, en tres pasos:
   - Los datos del parqueadero (nombre, NIT o cédula, teléfono y dirección). Aparecen en los
     tiquetes y recibos.
   - Los vehículos que recibe. Para cada uno: cupos (0 significa sin límite) y la tarifa de
     hora y fracción. Debajo se ve un ejemplo de cuánto se cobraría.
   - Un resumen de lo que sigue.
3. Si prefiere configurar todo después, use **Configurar después**. Todo lo del asistente se
   puede cambiar luego en Configuración.

Lo que conviene hacer después:

- Conectar la impresora en **Configuración, Impresora**.
- Crear un usuario para cada cajero en **Administración, Usuarios**.
- Elegir una memoria USB o una carpeta de la nube en **Configuración, Copias de seguridad**.
- Crear los planes de mensualidad y los medios de pago (Nequi, Daviplata, tarjeta…) cuando
  los necesite.

## 2. Turno del cajero

### Abrir el turno

En **Operación, Entradas y salidas**, escriba la base inicial de efectivo con la que empieza
y abra el turno. Sin turno abierto no se puede cobrar.

### Registrar una entrada (F2)

1. Presione **F2** desde cualquier pantalla o haga clic en la placa amarilla.
2. Escriba la placa y elija el tipo de vehículo.
3. Confirme. Se imprime el tiquete con el número, la placa y la hora de entrada.

PlacaBlanca no deja entrar dos veces la misma placa. Si la placa tiene una mensualidad
vigente, lo indica. En **Inicio** se ven los cupos ocupados y disponibles de cada tipo.

### Registrar una salida (F4)

1. Presione **F4** desde cualquier pantalla, escanee el código del tiquete o escriba la placa.
2. PlacaBlanca muestra el tiempo y el valor según la tarifa del vehículo.
3. Elija el medio de pago. En efectivo, escriba lo que le entregan y verá el cambio.
4. Confirme. Se imprime el recibo.

Un vehículo con mensualidad vigente sale sin cobro. Para dejar salir un vehículo sin cobrar
por otro motivo, use **Dar salida sin cobro**: queda registrado.

### Retiros, ingresos y gastos de efectivo

En **Operación, Turno y cierre**:

- **Retiro**: dinero que se saca del cajón (por ejemplo, para llevarlo al banco).
- **Ingreso**: dinero que se agrega al cajón (por ejemplo, más sencillo).
- **Gasto**: algo que se pagó con el efectivo del cajón. Elija su categoría.

Todos quedan en el resumen del turno y se tienen en cuenta en el efectivo esperado.

### Cerrar el turno

1. En **Turno y cierre**, cuente los billetes y monedas (el arqueo) o escriba el total
   contado.
2. Cierre el turno. Se imprime el comprobante de cierre.

El cajero no ve cuánto debería haber: el cierre es a ciegas. El administrador ve la
diferencia (sobrante o faltante) en **Caja, Cierres de caja**.

## 3. Mensualidades

En **Mensualidades** se venden y renuevan los planes de los clientes fijos:

1. Haga clic en vender, escriba la placa, los datos del cliente (nombre, tipo y número de
   documento, celular) y elija el plan. La placa debe corresponder al tipo de vehículo del
   plan: ABC123 para carro, ABC12D para moto.
2. Elija el medio de pago y confirme. Se imprime el recibo.

La lista muestra las mensualidades vigentes, las que están por vencer y las vencidas. Para
renovar, busque la placa o el cliente.

## 4. Anulaciones

Solo un administrador autoriza una anulación, escribiendo su usuario y clave. Se puede anular
un cobro, una entrada registrada por error o una mensualidad.

1. Abra **Caja, Anulaciones** y busque el tiquete, el recibo o la placa.
2. Escriba el motivo y pida al administrador que escriba su usuario y clave.

No se pueden anular cobros de un turno ya cerrado. Todas las anulaciones quedan en la lista
con quién las autorizó y por qué.

## 5. Administración y contabilidad

### Cierres de caja

**Caja, Cierres de caja** muestra cada turno con su base, cobros por medio de pago,
retiros, ingresos, gastos, el efectivo esperado, el contado y la diferencia.

### Gastos

En **Contabilidad, Gastos** el administrador registra lo que se paga para operar (arriendo,
servicios, nómina…) con su fecha, categoría, valor y medio de pago. Los gastos pagados con el
efectivo del cajón los registra el cajero en su turno. Un gasto se anula con un motivo.

### Reportes

En **Contabilidad, Reportes** elija el periodo (hoy, la semana, el mes o un rango) y verá:

- Ingresos, gastos y utilidad.
- Vehículos que salieron, mensualidades vendidas, cobro y tiempo promedio.
- Ingresos por tipo de vehículo, por medio de pago y por cajero, y gastos por categoría.

**Exportar a Excel** guarda el libro con todos los movimientos del periodo en la carpeta
Descargas, dentro de una carpeta PlacaBlanca, listo para el contador.

## 6. Configuración

- **Parqueadero**: datos de los tiquetes, leyenda al final del recibo y los minutos sin uso
  tras los que se cierra la sesión.
- **Vehículos y cupos**: activar o desactivar tipos de vehículo y fijar sus cupos.
- **Tarifas**: por minuto, por hora y fracción, o por bloque de horas, con minutos de gracia,
  cobro mínimo, tope por día, valor nocturno y redondeo. Cambiar un precio crea una tarifa
  nueva; los cobros anteriores conservan la suya.
- **Planes de mensualidad**: nombre, tipo de vehículo, días y valor.
- **Medios de pago**: los marcados como efectivo se suman a lo que debe haber en el cajón.
- **Impresora**: conexión USB o impresora de Windows, ancho del papel y prueba de impresión.
  Sin impresora, los tiquetes y recibos se ven en pantalla.

## 7. Copias de seguridad

PlacaBlanca hace sola una copia al día (al iniciar sesión o al cerrar un turno) y guarda las
últimas 30 en el equipo. En **Configuración, Copias de seguridad** puede:

- **Hacer copia ahora**.
- Elegir una **carpeta adicional**: una memoria USB o una carpeta de OneDrive o Google Drive.
  Cada copia se guarda también ahí. Si el equipo se daña, esa es la copia que salva los
  datos. Si la memoria no está conectada, aparece un aviso al iniciar sesión.
- **Restaurar** una copia. Antes de restaurar, PlacaBlanca guarda una copia de lo que hay
  ahora, por si se arrepiente. Después de restaurar, todos deben volver a iniciar sesión.

## 8. Instalar una versión nueva

PlacaBlanca no se actualiza solo. Para pasar a una versión nueva:

1. Cierre los turnos abiertos y haga una copia en **Configuración, Copias de seguridad**.
2. Cierre PlacaBlanca y ejecute el instalador de la versión nueva.

Los datos se conservan: están en la carpeta de datos de Windows, no en la del programa. Al
abrir, PlacaBlanca pone la base al día por su cuenta.

## 9. Usuarios y claves

En **Administración, Usuarios** el administrador crea usuarios, cambia su rol, los desactiva
y les pone una clave nueva si la olvidan. Cada persona puede cambiar su propia clave desde
su nombre, en el menú.

## 10. Preguntas frecuentes

**"El tipo de vehículo no tiene tarifa vigente".** Ese vehículo no tiene precio. El
administrador debe crearle una tarifa en **Configuración, Tarifas**.

**No imprime.** Revise que la impresora esté encendida y conectada, y haga una prueba en
**Configuración, Impresora**. Mientras tanto, el tiquete se ve en pantalla.

**Se cerró la sesión sola.** Pasaron los minutos sin uso configurados en **Configuración,
Parqueadero**. Vuelva a ingresar; nada se pierde.

**Se olvidó la clave del administrador.** Otro administrador puede ponerle una nueva en
Usuarios. Por eso conviene tener dos usuarios administradores.

## Guías de uso

Cada pantalla trae una guía corta que explica para qué sirve y cómo se usa, y los campos que no
son obvios tienen una ayuda debajo. Cuando ya conozca el sistema, ocúltelas con **Ocultar guías**
o con el interruptor **Guías de uso** del menú. Para verlas de nuevo, encienda el interruptor.
