# Roadmap

## V0.1.2 Móvil y acceso remoto (esta versión)

- Aplicación instalable, registro rápido, pantallas adaptadas al teléfono, sincronización, avisos y gestión de dispositivos.
- Acceso privado con Tailscale. Instrucciones y comparación en [ACCESO-MOVIL.md](ACCESO-MOVIL.md).

Pendiente de validar: instalación y avisos en teléfonos reales, y el acceso por Tailscale en el equipo.

Ideas que han quedado fuera: fotos de recibos y registro sin conexión con envío posterior.

## V0.1.1 Estabilidad

- **Finanzas**: movimientos previstos y realizados, fijos enlazados con su pago, saldo inicial sin dobles cómputos y previsión día a día.
- **Trading**: capital y límite de riesgo guardados al abrir cada operación. Aportaciones, retiradas, bonos y resultados por separado.
- **Demostración** en un entorno aparte.
- **Motor de agentes**: pasos que no se repiten, continuación tras un corte, control de concurrencia y cancelación completa.
- **Prueba de capacidades** de los modelos de IA.
- **Conversaciones** paginadas y sin envíos duplicados.
- **Centro de operaciones** orientado a decisiones, Bandeja, barra móvil y periodo común.

El detalle está en el [CHANGELOG](../CHANGELOG.md).

### Pendiente de validar

- Pasar la prueba de capacidades con modelos reales: los locales del equipo y al menos uno comercial.
- Usar la aplicación varias semanas con datos reales antes de dar por buenas la previsión y los avisos.

## V0.1 Base

- Quince secciones conectadas, centro de operaciones, búsqueda global y paleta de comandos.
- Cuentas de usuario, datos persistentes, exportación y borrado.
- Siete agentes con permisos, aprobaciones, delegación en paralelo, cancelación y registro completo.
- Proveedores de IA comerciales y locales. Consultas directas sin IA.
- Memoria que se consulta, edita, confirma y borra.
- Documentos PDF y de texto, buscables y con cita.
- Datos de demostración identificados.

Adelantado de versiones posteriores:

- **Finanzas**: patrimonio, movimientos, inversiones, gastos fijos, previsión y simulación.
- **Trading**: diario, R, esperanza, drawdown, errores, límites de riesgo y referencias.
- **Arbitraje**: designaciones, cobros enlazados con Finanzas, valoraciones y progresión.
- **Proyectos y Negocios**: versiones, errores, cartera de oportunidades y presupuestos.
- **Automatizaciones**: informes y tareas de agentes con horario.

## V0.2 Datos propios y asistencia

La arquitectura, el impacto, el esfuerzo y las dependencias de cada punto están en [V0.2.md](V0.2.md).

- **V0.2.0**: copias de seguridad y restauración, importación desde CSV con vista previa y detección de duplicados.
- **V0.2.1**: tarifas arbitrales, liquidaciones con conciliación de cobros y configuración inicial guiada.
- **V0.2.2**: presupuestos de IA, versiones de los recuerdos, bandeja inteligente e informe semanal coordinado.

Sin versión asignada:

- Presupuestos por categoría.
- Etiquetas y capturas en el diario de trading.
- Planes de entrenamiento con seguimiento.
- Propuestas comerciales en PDF.

## V0.3 Herramientas e integraciones

- Google Calendar y otros calendarios.
- Repositorios de GitHub, primero solo lectura.
- Precios de mercado para inversiones.
- Búsqueda web con fuentes.
- Reconocimiento de texto en PDF escaneados.
- Correo: borradores y envío con aprobación.

Cada integración entrará como herramienta con su riesgo y su permiso.

## V0.4 Proactividad

- Memoria semántica con vectores.
- Avisos por correo.
- Sugerencias que aprenden de lo que se acepta o descarta.

## V1.0 Comercial

- Verificación en dos pasos y recuperación de contraseña.
- Políticas por fila en PostgreSQL.
- Varias divisas con conversión.
- Planes, facturación y límites de uso.
- Otros idiomas.
- Auditoría de seguridad externa.
