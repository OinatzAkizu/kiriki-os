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

`src/domain/entities.ts` describe los 16 tipos de registro editables: campos, obligatoriedad, límites y ayudas. De ahí salen la validación del servidor, los formularios, la API `/api/records/[entidad]` y las herramientas de creación de los agentes. Añadir un campo es tocar ese archivo y la tabla.

## Datos

Las tablas con datos personales llevan `user_id`. Antes de guardar una relación, el servidor comprueba que el registro enlazado es de la misma persona.

| Área | Tablas |
| --- | --- |
| Acceso | `users`, `sessions`, `auth_attempts` |
| Finanzas | `accounts`, `transactions`, `recurring`, `holdings`, `holding_valuations` |
| Trading | `trades`, `trading_benchmarks` |
| Arbitraje | `matches` |
| Trabajo | `projects`, `milestones`, `tasks`, `opportunities` |
| Organización | `events`, `goals`, `habits`, `habit_logs` |
| Conocimiento | `memories`, `documents`, `document_blobs`, `document_chunks` |
| Agentes | `ai_providers`, `agent_settings`, `conversations`, `messages`, `runs`, `run_steps`, `approvals` |
| Automatización | `automations`, `reports`, `alert_dismissals` |
| Registro | `activity` |

### Un ingreso, un solo registro

Un partido cobrado, una operación cerrada o un encargo cobrado generan su movimiento en Finanzas. La clave única `(usuario, módulo, registro, parte)` impide duplicarlo: editar el partido actualiza el movimiento y quitar el cobro lo elimina. Esos movimientos no se editan a mano en Finanzas.

## Agentes

Siete agentes con responsabilidad, herramientas y permisos propios: KIRIKI coordina, y Financiero, Trading, Arbitral, Programación, Empresarial y Productividad son especialistas.

1. Cada mensaje crea una **ejecución** (`runs`), y cada herramienta o encargo es un **paso** (`run_steps`).
2. KIRIKI puede encargar trabajo a varios especialistas en paralelo. Cada encargo es una ejecución hija.
3. Antes de cada herramienta, el código comprueba permiso y argumentos. Si hace falta permiso, la ejecución se guarda y queda en espera, sin ocupar ningún proceso.
4. El estado completo se guarda en cada paso. Si el servidor se reinicia, la ejecución se retoma.
5. Las cifras, tablas y gráficos se construyen con el resultado de la herramienta, no con el texto del modelo.

Una ejecución se detiene tras 16 turnos sin respuesta final.

### Añadir una herramienta

Se define en `src/server/agents/tools` con nombre, descripción, esquema de argumentos, agentes que la usan, riesgo (`read`, `write` o `sensitive`) y permiso inicial. La pantalla de permisos la recoge sola.

## Proveedores de IA

`src/server/ai/types.ts` define una interfaz neutra. Hay dos adaptadores: Anthropic, con su SDK, y uno genérico para servicios compatibles con OpenAI, que cubre también modelos locales. Los modelos se piden al proveedor: no hay nombres escritos en el código.

## Memoria

- **A corto plazo**: los últimos mensajes de la conversación.
- **A largo plazo**: recuerdos con categoría y origen. Un agente solo puede **proponer** uno, con una cita literal que el código comprueba contra lo que ha escrito el usuario. Hasta que se confirma, queda como «sin confirmar».
- **Estructurada**: los propios módulos.
- **Búsqueda**: texto completo en español de PostgreSQL. Entiende variantes de una palabra, no sinónimos. La búsqueda por significado, con vectores, está en el roadmap.
- **Historial de acciones**: tabla `activity`, con autor, acción y registro.

## Tareas en segundo plano

Un ciclo cada 15 segundos recupera ejecuciones interrumpidas y lanza automatizaciones pendientes. Varias copias pueden funcionar a la vez: `for update skip locked` evita que dos ejecuten lo mismo. Las horas siguen la zona horaria del usuario, con cambios de hora incluidos.

## Decisiones

- **Fechas e importes**: los días son fechas sin hora, en la zona del usuario. Los importes se guardan como decimales exactos.
- **Una divisa por usuario**: cambiarla cambia el símbolo, no convierte.
- **Sin precios de mercado**: los introduce el usuario y se guarda su histórico.
- **Documentos en PostgreSQL**: hasta 15 MB cada uno. Simplifica copias y borrado; si crecen mucho, convendrá pasarlos a un almacén de objetos.
