# Cambios

## 0.1.2

KIRIKI OS en el teléfono: la misma aplicación, instalable y con los datos al día en todos los dispositivos.

### Antes de actualizar

Haz una copia de la base de datos ([cómo](README.md#copias-de-seguridad)). Se añaden dos tablas y dos columnas; no se modifica ningún registro. La instalación sigue siendo accesible solo desde el propio equipo hasta que [configures el acceso](docs/ACCESO-MOVIL.md).

### Nuevo

- **Aplicación instalable** en Android, iOS y escritorio, con icono, pantalla de arranque y accesos directos.
- **Sincronización**: lo que se guarda en un dispositivo aparece en los demás en unos segundos. Un encargo iniciado en el ordenador se sigue y se aprueba desde el teléfono.
- **Registro rápido** de gastos, ingresos y operaciones, con lo que más usas a un toque.
- **Pérdida de conexión**: la aplicación avisa, conserva lo escrito y repetir el envío no duplica el registro.
- **Actualizaciones**: avisa de que hay una versión nueva y la aplica cuando tú quieras, sin perder lo que estabas escribiendo.
- **Avisos** en el teléfono, opcionales: decisiones pendientes, informes y encargos largos. No llevan importes ni nombres.
- **Configuración → Móvil y dispositivos**: código QR, instalación, avisos y sesiones abiertas, que se pueden cerrar a distancia.
- **Próximos partidos** en Arbitraje, del más cercano al más lejano y con enlace al mapa.

### Cambiado en el móvil

- Las tablas pasan a ser listas agrupadas por fecha, con el importe a la derecha. Los filtros se abren con «Opciones».
- Los formularios suben desde abajo. Los botones de aprobar y rechazar son más grandes.
- En el asistente, Intro añade una línea y se envía con el botón.
- Los gráficos de columnas se recorren con el dedo. «Registrar» también sube documentos.

El escritorio no cambia, salvo la sección de próximos partidos y la nueva pestaña de configuración.

### Seguridad

- El teléfono guarda solo el programa. Las páginas y los datos no se copian a su caché.
- Las direcciones de los avisos se guardan cifradas y solo se admiten los servicios de Google, Mozilla, Microsoft y Apple.
- La base de datos y los modelos de IA siguen sin publicarse en la red.

### Comprobado

- Recorridos completos a 360, 390 y 430 px con dos dispositivos a la vez: entrar, instalar, preguntar a un agente, registrar una operación, ver el patrimonio, aprobar una acción, sincronizar, perder la conexión y actualizar.
- Una actualización entre dos compilaciones distintas con la aplicación abierta.
- Todo ello en un navegador Chromium que imita un teléfono y con una **IA simulada**.

### Limitaciones conocidas

- **Sin probar en teléfonos reales**: la instalación en Android y iPhone, la llegada de los avisos y el acceso por Tailscale.
- Con el ordenador apagado no se puede consultar ni registrar nada. No hay modo sin conexión, para no dejar datos financieros en el teléfono.
- Lo escrito sin enviar se conserva al recargar, no al cerrar la aplicación del todo.
- No se pueden subir fotos: los documentos admitidos son TXT, MD, CSV, JSON y PDF.
- Los accesos directos del icono no existen en iPhone.

## 0.1.1

Versión de estabilidad: cálculos fiables, ejecuciones que no se duplican y una demostración aparte de tus datos.

### Antes de actualizar

Haz una copia de la base de datos ([cómo](README.md#copias-de-seguridad)). La actualización modifica las tablas al arrancar y no tiene vuelta atrás sin esa copia.

Qué pasa con lo que ya tenías:

- **Movimientos con fecha futura**: pasan a ser previstos y dejan de contar en el saldo hasta que los confirmes.
- **Fijos mensuales**: solo se enlazan con un movimiento anterior si el concepto es exactamente el mismo. Los demás del mes en curso aparecen en la Bandeja para que los confirmes.
- **Capital y límite de trading**: no tenían fecha, así que valen desde el día de la actualización. Las operaciones anteriores quedan sin límite que comprobar. Si añades el capital y la regla con su fecha real, se completan.
- **Demostración mezclada con tus datos**: se separa. Si un registro tuyo estaba en una cuenta o un proyecto ficticios, pasa a uno vacío llamado «Cuenta por revisar» o «Proyecto por revisar».
- **Ejecuciones fallidas de la V0.1**: solo se pueden reintentar si no llegaron a cambiar nada, porque entonces no se guardaba hasta dónde habían llegado.

### Corregido

**Finanzas**

- Un ingreso extraordinario ya no resta de los ingresos fijos pendientes, ni un gasto extraordinario da por pagado un fijo. Un fijo solo está hecho si tiene su movimiento enlazado.
- Los movimientos son realizados o previstos. Los previstos no mueven el saldo y pasada su fecha piden confirmación.
- Los anteriores a la fecha del saldo inicial se conservan en el historial, pero no vuelven a sumar.
- La previsión coloca cada cobro, vencimiento y movimiento en su día y avisa del punto más bajo, aunque sea a mitad de mes. Lo atrasado se espera hoy.

**Trading**

- Cada operación guarda el capital y el límite de riesgo de cuando se abrió, y se juzga con ellos.
- El capital distingue aportaciones, retiradas, bonos y resultados. Los bonos no amplían el límite.
- La regla de riesgo tiene fecha: cambiarla no altera las operaciones anteriores.

**Demostración**

- Es un entorno aparte, con su propio dueño. Borrarla no puede tocar tus registros. Se entra y se sale con un clic y una banda lo recuerda.

**Agentes y automatizaciones**

- Cada acción guarda su resultado en la misma transacción que el cambio. Al retomar una ejecución, lo hecho no se repite.
- «Continuar» sigue desde el paso en que se quedó, también con encargos a especialistas.
- Una sola respuesta en curso por conversación y una sola ejecución viva por automatización, garantizado por la base de datos.
- Si dos procesos atienden la misma ejecución, solo el que tiene el turno puede escribir.
- Tras una caída, una ejecución se retoma sola hasta tres veces. Los fallos pasajeros del proveedor se reintentan con espera.
- Cancelar detiene también los encargos y cierra sus permisos pendientes. Un permiso no se puede decidir dos veces.
- La misma cita de una automatización no genera dos informes.

**Conversaciones**

- Se abren por los mensajes más recientes y los anteriores se cargan bajo demanda, sin límite de longitud.
- Un doble clic o un reintento de la red no envía dos veces el mismo mensaje.

### Nuevo

- **Prueba de capacidades** para modelos de IA: siete pruebas con llamadas reales al modelo (responder, usar herramientas, interpretar resultados, datos estructurados, coordinar, gestionar errores y respetar permisos). Enseña cada resultado y un veredicto.
- **Centro de operaciones orientado a decisiones**: prioridades con su motivo, decisiones pendientes, compromisos pasados, en curso y próximos, acciones rápidas y avisos que se resuelven desde ahí. Los bloques se eligen y ordenan.
- **Bandeja**: permisos, confirmaciones, recuerdos propuestos, avisos e informes sin leer.
- **Móvil**: barra inferior con inicio, bandeja, registrar, asistente y agenda.
- **Periodo común** a Finanzas, Trading y Arbitraje, que se mantiene al cambiar de sección.
- **Gráficos** con el eje proporcional al tiempo y sin meses omitidos.
- Fecha prevista de cobro en los partidos.

### Comprobado

- Pruebas de dominio, servidor y migración, incluida una base de la V0.1 con datos reales y de demostración mezclados.
- Pruebas de navegador de las secciones a cinco anchos, de 390 a 1920 px.
- **Los agentes se han probado con un servidor de IA simulado.** La prueba de capacidades aún no se ha pasado con ningún modelo real. Con la V0.1 se comprobó Ollama en un equipo real, con respuestas lentas y algún error de interpretación. Anthropic y los demás servicios comerciales no se han probado nunca con una clave real.

### Limitaciones conocidas

- La copia de seguridad es manual y la exportación en JSON no se puede volver a cargar.
- El plazo de cobro de un partido sin fecha se supone de 30 días.
- La previsión reparte el gasto variable según la media de hasta tres meses. Con menos de un mes de datos no lo estima.
- Una sola divisa por cuenta de usuario y precios de inversiones introducidos a mano.
- Cancelar detiene lo que falta, no deshace lo que un agente ya hubiera guardado. Queda en Historial.
- Los modelos locales pequeños pueden dar bien la cifra y equivocarse al explicarla. Las cifras, tablas y gráficos los construye la aplicación; el texto es del modelo.

El resto está en el [roadmap](docs/ROADMAP.md) y los límites de protección, en [SEGURIDAD](docs/SEGURIDAD.md#límites-conocidos).

## 0.1.0

Primera versión: quince secciones conectadas, siete agentes con permisos y aprobaciones, memoria, documentos, automatizaciones, exportación y borrado de datos.
