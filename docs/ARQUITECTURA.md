# Arquitectura

Una aplicación Next.js con PostgreSQL. No hay cola ni caché externas: la base de datos reparte también el trabajo en segundo plano.

```
src/domain       Reglas puras: cálculos, entidades, fechas, bloques de resultado
src/server       Base de datos, sesión, servicios, agentes, proveedores de IA, tareas
src/app          Páginas y API
src/components   Interfaz
src/worker.ts    Tareas en segundo plano en un proceso aparte (opcional)
```

Las dependencias van en un sentido: `domain` no conoce a nadie, `server` usa `domain`, y `app` usa ambos. El código de `server` no puede llegar al navegador: lo impide `server-only` al compilar.

## Registro de entidades

`src/domain/entities.ts` describe los 18 tipos de registro editables: campos, obligatoriedad, límites y ayudas. De ahí salen la validación del servidor, los formularios, la API `/api/records/[entidad]` y las herramientas de creación de los agentes. Añadir un campo es tocar ese archivo y la tabla.

## Datos

Las tablas con datos personales llevan `user_id`. Antes de guardar una relación, el servidor comprueba que el registro enlazado es de la misma persona.

| Área | Tablas |
| --- | --- |
| Acceso | `users`, `sessions`, `auth_attempts` |
| Finanzas | `accounts`, `transactions`, `recurring`, `holdings`, `holding_valuations` |
| Trading | `trades`, `capital_movements`, `risk_rules`, `trading_benchmarks` |
| Arbitraje | `matches` |
| Trabajo | `projects`, `milestones`, `tasks`, `opportunities` |
| Organización | `events`, `goals`, `habits`, `habit_logs` |
| Conocimiento | `memories`, `documents`, `document_blobs`, `document_chunks` |
| Agentes | `ai_providers`, `agent_settings`, `conversations`, `messages`, `runs`, `run_steps`, `approvals` |
| Automatización | `automations`, `reports`, `alert_dismissals` |
| Registro | `activity` |

### Un ingreso, un solo registro

Un partido cobrado, una operación cerrada o un encargo cobrado generan su movimiento en Finanzas. La clave única `(usuario, módulo, registro, parte)` impide duplicarlo: editar el partido actualiza el movimiento y quitar el cobro lo elimina. Esos movimientos no se editan a mano en Finanzas.

### Qué cuenta en un saldo

`src/domain/finance.ts` responde a las tres preguntas que antes se mezclaban:

- **¿Ha ocurrido?** Un movimiento está `posted` (realizado) o `planned` (previsto). Solo cuenta lo realizado y con fecha de hoy o anterior.
- **¿Está ya en el saldo inicial?** Lo anterior a la fecha de apertura de la cuenta aparece en el historial y en los gastos por categoría, pero no vuelve a sumar en el saldo.
- **¿Liquida un fijo?** Solo si el movimiento lleva `recurring_id`. Ni la categoría ni el importe lo deciden; un parecido se propone en la Bandeja.

La previsión se hace en dos pasos. `planForecast` reúne lo que falta por ocurrir, cada cosa en su fecha. `runPlan` lo recorre día a día y encuentra el punto más bajo. El plan no contiene historial, así que se envía al navegador y la simulación responde al instante.

### Capital y riesgo en Trading

El capital de un instante se reconstruye con lo ocurrido hasta entonces: aportaciones menos retiradas, más resultados. Los bonos van aparte y no amplían el límite. Al abrir una operación se guardan `capital_at_open` y `risk_limit_at_open`, y con ellos se juzga siempre. Si falta el dato, se dice; no se usa el de hoy.

### Demostración

Es otro propietario: una fila en `users` cuyo `demo_of` apunta al titular, que no puede iniciar sesión. La sesión lleva una marca y, mientras está activa, todas las lecturas y escrituras usan ese propietario. La separación es la misma que hay entre dos personas, sin filtros especiales que alguien pueda olvidar. Borrarla elimina esa fila y lo que cuelga de ella.

## Agentes

Siete agentes con responsabilidad, herramientas y permisos propios: KIRIKI coordina, y Financiero, Trading, Arbitral, Programación, Empresarial y Productividad son especialistas.

1. Cada mensaje crea una **ejecución** (`runs`), y cada herramienta o encargo es un **paso** (`run_steps`).
2. KIRIKI puede encargar trabajo a varios especialistas en paralelo. Cada encargo es una ejecución hija.
3. Antes de cada herramienta, el código comprueba permiso y argumentos. Si hace falta permiso, la ejecución se guarda y queda en espera, sin ocupar ningún proceso.
4. El estado completo se guarda en cada paso.
5. Las cifras, tablas y gráficos se construyen con el resultado de la herramienta, no con el texto del modelo.

Una ejecución se detiene tras 16 turnos sin respuesta final.

### Cortes, reintentos y concurrencia

| Problema | Cómo se evita |
| --- | --- |
| Repetir un cambio ya hecho | Cada paso tiene una clave única (turno y posición). Su resultado se guarda **en la misma transacción** que el cambio: o están los dos o ninguno. Al retomar, un paso con resultado se lee, no se ejecuta |
| Dos procesos con la misma ejecución | Quien la toma recibe un turno (`lease_id`). Toda escritura comprueba que sigue siendo suyo; si no, se descarta |
| Dos respuestas a la vez | Índices únicos parciales: una ejecución viva por conversación y por automatización |
| El servidor se cae | Sin señal durante un minuto, la ejecución vuelve a la cola y continúa. Tras tres recuperaciones se da por fallida |
| El proveedor falla un momento | La llamada se reintenta con espera. Aún no se ha ejecutado nada, así que repetirla no tiene efectos |
| Doble envío de un mensaje | El navegador pone un identificador por envío. El segundo devuelve el primero |
| La misma cita dos veces | La automatización reserva la cita y lo que genera lleva su clave |

- **Encargos**: al continuar una petición se reanudan los encargos cortados. Los que ya respondieron se quedan como estaban.
- **Cancelar** detiene la ejecución y todo lo que cuelga de ella, cierra sus aprobaciones y corta la llamada al modelo. No deshace cambios ya guardados.
- **Aprobar** bloquea la fila: una aprobación se decide una vez, y no sirve si su ejecución ya terminó.

### Añadir una herramienta

Se define en `src/server/agents/tools` con nombre, descripción, esquema de argumentos, agentes que la usan, riesgo (`read`, `write` o `sensitive`) y permiso inicial. La pantalla de permisos la recoge sola.

## Proveedores de IA

`src/server/ai/types.ts` define una interfaz neutra. Hay dos adaptadores: Anthropic, con su SDK, y uno genérico para servicios compatibles con OpenAI, que cubre también modelos locales. Los modelos se piden al proveedor: no hay nombres escritos en el código.

**Prueba de capacidades** (`src/server/ai/evaluate.ts`): siete pruebas con llamadas reales al modelo y herramientas ficticias, sin acceso a datos del usuario. Cada resultado lo decide el código comparando la respuesta con lo esperado, no el modelo. Se guarda con el nombre del modelo y se borra si este cambia.

## Memoria

- **A corto plazo**: los últimos mensajes de la conversación. La pantalla carga 30 y pide los anteriores bajo demanda; el historial no tiene límite.
- **A largo plazo**: recuerdos con categoría y origen. Un agente solo puede **proponer** uno, con una cita literal que el código comprueba contra lo que ha escrito el usuario. Hasta que se confirma, queda como «sin confirmar».
- **Estructurada**: los propios módulos.
- **Búsqueda**: texto completo en español de PostgreSQL. Entiende variantes de una palabra, no sinónimos. La búsqueda por significado, con vectores, está en el roadmap.
- **Historial de acciones**: tabla `activity`, con autor, acción y registro.

## Tareas en segundo plano

Un ciclo cada 15 segundos recupera ejecuciones interrumpidas y lanza automatizaciones pendientes. Varias copias pueden funcionar a la vez: `for update skip locked` evita que dos ejecuten lo mismo. Las horas siguen la zona horaria del usuario, con cambios de hora incluidos.

## Varios dispositivos

- **Pulso**: cada pantalla visible pregunta a `/api/pulse` cada 4 segundos. La respuesta es la compilación en marcha y una huella de los datos, nunca los datos. Si la huella cambia, la página se vuelve a pedir; si falla dos veces, no hay conexión; si cambia la compilación, hay versión nueva. Una sola petición para las tres cosas, sin mantener conexiones abiertas que un móvil corta al apagar la pantalla.
- **Envíos repetibles**: el cliente propone el identificador del registro en `Idempotency-Key`. Repetir el mismo envío devuelve el que ya existe.
- **Trabajador de servicio**: `src/server/service-worker.ts`, servido en `/sw.js` con el nombre de la compilación. La versión nueva espera a que la persona la acepte.
- **Avisos**: `src/server/services/push.ts`. Una suscripción por sesión; al cerrar la sesión desaparece.

## Decisiones

- **Fechas e importes**: los días son fechas sin hora, en la zona del usuario. Los importes se guardan como decimales exactos.
- **Una divisa por usuario**: cambiarla cambia el símbolo, no convierte.
- **Sin precios de mercado**: los introduce el usuario y se guarda su histórico.
- **Documentos en PostgreSQL**: hasta 15 MB cada uno. Simplifica copias y borrado; si crecen mucho, convendrá pasarlos a un almacén de objetos.
