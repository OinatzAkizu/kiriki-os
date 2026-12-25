# Sistema de diseño de KIRIKI OS

Este documento recoge las decisiones visuales y su motivo. Si una decisión cambia, se cambia aquí en el mismo commit.

Los valores viven en `src/app/globals.css`. Ningún componente escribe un color, un radio o un tamaño de letra a mano: la configuración de Tailwind elimina las escalas de serie y deja solo estas.

## Idea

Un puesto de mando personal que se usa cada día. Tres reglas:

1. **Una hoja, no un mosaico de tarjetas.** El centro de operaciones es una sola superficie dividida por líneas finas. El tamaño de cada zona depende de su importancia.
2. **El color es una señal.** Verde y rojo solo significan resultado; el lima, acción o «ahora». Lo demás es neutro.
3. **Cada cifra lleva a su origen.** No hay métricas decorativas: todo indicador abre la sección de donde sale.

El elemento propio es el **carril del día**: una línea horaria con los compromisos y una marca lima en la hora actual. Lo pasado se atenúa, lo que está en curso lleva borde lima y un solape, ámbar; siempre con su texto. El símbolo es una cresta de gallo hecha con tres barras sobre una base, que también se lee como un gráfico.

## Color

Cada color se define una vez con `light-dark(claro, oscuro)`. El tema puede ser oscuro (por defecto), claro o el del sistema.

| Variable | Uso | Oscuro | Claro |
| --- | --- | --- | --- |
| `bg` | Fondo | `#0C1015` | `#FAFAFB` |
| `panel` | Paneles | `#141B23` | `#FFFFFF` |
| `raised` | Selección, elementos elevados | `#1C2530` | `#F2F2F3` |
| `line` | Divisiones | `#28313C` | `#E3E4E8` |
| `line-strong` | Bordes de campos y botones | `#5D6B7B` | `#8B909B` |
| `text` | Texto | `#F1F4F8` | `#17191C` |
| `text-2` | Texto secundario | `#9AA6B5` | `#5C616C` |
| `text-3` | Notas | `#8492A3` | `#696E79` |
| `action` | Botón principal | `#D0F278` | `#17191C` |
| `mark` | Navegación activa, «ahora», progreso | `#D0F278` | `#5A7310` |
| `info` | Información, foco | `#82A8F5` | `#2F62C4` |
| `pos` | Resultado positivo | `#47B881` | `#1F7A4F` |
| `neg` | Resultado negativo, error, borrar | `#E56B75` | `#BF3440` |
| `warn` | Fuera de plazo, espera decisión | `#E0B25A` | `#8A5A08` |
| `wash` | Banda de demostración | `#1B2417` | `#FBE1D1` |

Decisiones:

- La paleta oscura es la del encargo. Se añaden `text-3`, `line-strong` y `warn`, que no estaban y hacían falta.
- `line-strong` es más claro que el borde del encargo porque un campo debe distinguirse de su fondo.
- `action` y `mark` están separados. El lima no se lee sobre blanco, así que en claro el botón principal es tinta y las marcas son oliva.
- Todos los textos alcanzan al menos 4,5:1 sobre `bg`, `panel` y `raised` en los dos temas. El más justo es `text-3` sobre `raised` en claro, con 4,57:1.
- Un gasto normal es neutro. El rojo queda para pérdidas, desviaciones y errores.

## Tipografía

- **Inter Variable** para la interfaz, **Geist Mono** para horas, duraciones, identificadores y nombres de modelo. Se sirven desde la aplicación, sin pedir nada a terceros.
- Escala: 11, 12, 13 (base), 14, 16, 20 (título de página) y 28 px (cifra principal).
- Pesos: 400, 510 para etiquetas, 560 para cifras y 590 para títulos.
- Cifras tabulares en tablas y estadísticas.
- Sin versalitas ni etiquetas en mayúsculas. Los datos se separan con comas, no con puntos medios.

## Espacio, forma y profundidad

- Escala de 4 px. Filas de tabla de 36 px, controles de 32 px, 40 px en pantallas táctiles.
- Radios: 6 px en controles, 8 px en bloques, 10 px en paneles.
- La separación se hace con líneas de 1 px y cambios de tono. Solo llevan sombra los elementos que flotan: menús, paleta y diálogos.
- Sin degradados decorativos. La única transparencia graduada es el relleno bajo una línea de evolución.

## Estructura

- Barra lateral de 232 px, plegable. Barra superior con búsqueda, creación, tema y panel. Panel derecho de 320 px con asistente y contexto.
- Todas las secciones siguen el mismo orden: título y acción principal, vistas, cifras, contenido.
- Rejilla de 12 columnas con zonas de 3 a 12.

| Ancho | Comportamiento |
| --- | --- |
| desde 1024 px | Rejilla completa; el panel derecho convive con el contenido |
| 768 a 1023 px | Una columna, barra lateral visible, tablas sin columnas secundarias |
| menos de 768 px | Menú en cajón, barra inferior, carril del día como lista, cifras de dos en dos |

El contenido deja de crecer a 1440 px, o a 1600 px en el centro de operaciones.

### Centro de operaciones

Responde a tres preguntas en este orden: qué hago hoy, qué espera mi respuesta y qué viene. Las cifras van después.

- Arriba, un resumen en frases calculado con los datos, cada cifra enlazada a su origen, y las acciones rápidas. Es la parte fija.
- Debajo, bloques que cada persona elige y ordena. Se reparten en filas de 12 columnas y el último de cada fila se estira: nunca quedan huecos.
- **Prioridad**: lleva siempre el motivo por el que está ahí, y es un dato («Vencida hace 2 días»), no una opinión.
- **Decisión**: espera una respuesta y se resuelve en el sitio. No se puede descartar sin responder si bloquea algo.
- **Aviso**: conviene verlo, no bloquea nada y se puede descartar. Tiene un botón que lleva a resolverlo.

### Bandeja

Misma distinción, sin mezclar: permisos, por confirmar, recuerdos propuestos, y al final avisos e informes. El número del menú cuenta solo lo que espera respuesta, nunca los avisos.

### Móvil

La barra inferior tiene cinco destinos: Inicio, Bandeja, Registrar, Asistente y Agenda. «Registrar» es el único relleno, en el centro, porque es lo que más se hace con el teléfono. Una acción que ya está en ella no se repite en la cabecera. Las notas largas de una sección pasan debajo de su título en lugar de recortarlo.

No es el escritorio encogido. Por debajo de 768 px:

- **Registrar** abre una hoja con Gasto, Ingreso y Operación en grande y lo demás en lista. El registro rápido pide lo mínimo: importe primero, a 34 px, y lo habitual en fichas de un toque. Ganada o perdida se elige con un botón porque el teclado numérico no tiene signo menos. «Todos los campos» lleva al formulario completo sin perder lo escrito.
- **Tablas**: cada fila es una línea con el nombre, el importe a la derecha y el resto debajo. Se agrupan por día si hay varias filas por día, y por mes si no. Búsqueda a la vista; filtros, orden y exportación, en «Opciones». Una cifra secundaria lleva delante el nombre de su columna.
- **Hojas**: por debajo de 560 px suben desde abajo, con las acciones junto al pulgar.
- **Cabecera**: la acción principal se queda en su icono. Solo una, para que no haya dos iguales.
- **Zonas táctiles**: 40 px como mínimo y 44 px en aprobar, rechazar y guardar.

### Estado de la conexión

Una banda fina bajo la barra superior, solo cuando hace falta: ámbar sin conexión, neutra con versión nueva. Ninguna tapa el contenido ni interrumpe lo que se está escribiendo.

### Demostración

Banda de color `wash` bajo la barra superior, en todas las pantallas, con la salida a la vista. No es un aviso que se cierra: mientras se ven datos inventados, se dice.

## Componentes

En `src/components/ui`: botones, menús, diálogos, panel lateral, avisos, estados, progreso, esqueletos, estados vacíos y de error. En `records`: tablas y formularios, generados desde el registro de entidades. En `charts`: líneas, barras y clasificaciones.

- **Botones**: uno principal por vista. Dicen lo que hacen: «Guardar límite», no «Aceptar».
- **Tablas**: ordenar, filtrar, paginar y exportar a CSV. La barra de herramientas desaparece si la tabla es corta. Pulsar una fila la abre.
- **Estados**: un punto de color y siempre su texto.
- **Menús**: se cierran al desplazar la página solo si su botón se mueve.
- **Vacíos**: explican qué va ahí y ofrecen crearlo.
- **Confirmación**: borrar pide confirmar y nombra lo que se borra.
- **Aprobación de un agente**: borde ámbar, qué quiere hacer, por qué se pregunta, y dos botones.
- **Resultados de agentes**: cifras, tablas y gráficos los construye el código con los datos consultados. El texto del modelo va aparte.
- **Iconos**: solo Lucide, de 13 a 16 px.

## Gráficos

- Un solo eje. Líneas de 2 px, barras de hasta 24 px con 4 px de radio en el extremo del dato.
- Colores de serie validados para daltonismo en los dos temas: `#6A93E8` y `#C98B2E` en oscuro, `#3B6FD4` y `#B7791F` en claro.
- Leyenda a partir de dos series. El texto nunca lleva el color de la serie.
- Todos muestran el valor al pasar el cursor y tienen «Ver tabla».
- El eje horizontal es proporcional al tiempo: un hueco de un mes se ve como un mes. Los meses y semanas sin datos aparecen, a cero.
- Todo gráfico dice qué periodo enseña, junto al título.
- El margen del eje se ajusta a su cifra más larga: ninguna sale cortada.

### Periodo

Un solo filtro, arriba a la derecha junto a la acción principal, con las mismas opciones en Finanzas, Trading y Arbitraje. Se conserva al cambiar de sección y va en la dirección, así que se puede guardar o compartir. Lo que no depende de él, como el saldo de hoy o la previsión, no lo enseña.

## Movimiento y accesibilidad

- 120 ms para aparecer, 180 ms para paneles. Nada se anima solo, salvo el indicador de algo en marcha. Se respeta la preferencia de movimiento reducido.
- Todo se maneja con teclado. `Ctrl+K` abre la paleta, `Ctrl+J` el panel y `G` más una letra cambia de sección.
- Foco visible siempre. Los diálogos atrapan el foco y lo devuelven al cerrarse.
- En pantallas táctiles, los enlaces pequeños tienen una zona de pulsación ampliada.

## Referencias

Se consultaron las seis guías de Refero indicadas en el encargo y la guía «Steep» adjunta; todas estaban accesibles. De cada una se tomó un criterio, no su aspecto:

| Referencia | Qué se aprovecha |
| --- | --- |
| Linear | Líneas finas, densidad y un solo acento por vista |
| Fey | El color como señal en finanzas y trading |
| Sana Agents | Conversación plana, con profundidad por tono |
| Dovetail | Datos técnicos en monoespaciada, superficies sin sombra |
| Attio | Tablas y registros compactos |
| Origin Financial | Finanzas sobre superficies tranquilas |
| Steep | Solo el tema claro: tinta como acción y una superficie cálida |

Donde Steep contradecía el encargo, con su tipografía serif y su papel cálido, prevalece el encargo.

## Comprobado

Las pruebas de `tests/e2e` recorren todas las secciones a 360, 390, 430, 768, 1280, 1440 y 1920 px y fallan si algo se desborda o hay errores en consola. Otra recorre los botones y comprueba que cada uno hace algo.
