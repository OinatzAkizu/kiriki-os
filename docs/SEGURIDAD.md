# Seguridad

## Acceso

- Contraseñas con argon2id. Mínimo 10 caracteres.
- Sesiones de 30 días en una cookie que JavaScript no puede leer. La base de datos guarda solo su resumen. Cambiar la contraseña cierra las demás.
- Ocho intentos fallidos por cuenta cada 15 minutos.
- El registro se cierra tras la primera cuenta, salvo que se indique lo contrario.
- Las peticiones que cambian datos deben venir de la propia aplicación.
- Política de contenido con un código por página: solo se ejecutan los scripts de la aplicación.

## Teléfono y acceso remoto

- KIRIKI OS escucha solo en el propio equipo. Tailscale lo alcanza desde dentro, sin abrir puertos, y solo para tus dispositivos. La contraseña se sigue pidiendo.
- El trabajador de servicio guarda código, tipografías e iconos. No intercepta la API y nunca guarda páginas: sin conexión enseña una pantalla sin datos. Una prueba revisa lo que queda en la caché.
- Lo escrito y no enviado se guarda en la memoria de la pestaña, para sobrevivir a una recarga. Se borra al enviarlo, al descartarlo, al cerrar sesión y al cerrar la aplicación.
- Los avisos llevan un texto fijo, sin importes ni nombres. Sus direcciones se cifran, y solo se admiten las de los servicios de los navegadores: así una cuenta no puede usar el servidor para llamar a otros sitios.
- Las claves con las que se firman los avisos las crea el servidor y se guardan cifradas.
- Cerrar la sesión de un dispositivo a distancia retira también sus avisos.
- El acceso directo por wifi está desactivado. Va sin cifrar: quien esté en la misma red podría leer la contraseña.

## Separación entre usuarios

Cada consulta filtra por el usuario de la sesión, y antes de enlazar un registro con otro el servidor comprueba que ambos son del mismo dueño. Las pruebas intentan leer, editar, borrar y enlazar datos ajenos. Esta separación depende del código: PostgreSQL aún no la impone por su cuenta con políticas por fila, que están en el roadmap como segunda barrera.

La demostración usa esta misma separación: es otro propietario. Desde ella no se puede exportar, cambiar la contraseña, tocar los modelos de IA ni borrar la cuenta.

## Claves de IA

Se cifran con AES-256-GCM y se atan a su dueño. La API nunca las devuelve: la interfaz solo sabe si hay una guardada. No salen en la exportación.

La dirección de un proveedor se comprueba para que no apunte a la red interna del servidor cuando el registro está abierto.

## Agentes

| Riesgo | Ejemplo | Permisos posibles |
| --- | --- | --- |
| Consultar | Ver el flujo de caja | Permitir, preguntar, denegar |
| Modificar | Crear una tarea | Permitir, preguntar, denegar |
| Sensible | Eliminar un registro | Preguntar o denegar, nunca permitir |

- El permiso se comprueba en el código, no en las instrucciones del modelo.
- La aprobación guarda la acción exacta. Se ejecuta esa, no una nueva, y una sola vez aunque el servidor se caiga a mitad.
- Cancelar una ejecución anula los permisos que tuviera pendientes.
- **No existen** herramientas para pagar, operar en bolsa, enviar mensajes ni navegar por internet. Ningún permiso las activa.
- Todo queda registrado: herramienta, argumentos, resultado, error y autor.

## Instrucciones maliciosas en documentos

Un documento puede contener texto pensado para engañar a un agente. Dos medidas:

1. El contenido llega al modelo marcado como externo, y se le quita cualquier marca que intente cerrar ese bloque.
2. Desde que un agente lee un documento, **cualquier cambio pide aprobación**, aunque estuviera permitido. Se aplica a quien le encargó la tarea y al resto de la conversación.

La segunda es la que protege de verdad. La primera ayuda, pero ningún modelo es inmune a un texto hábil: lee qué te piden aprobar.

## Tus datos

- **Exportar**: todo en un archivo JSON, desde Configuración → Datos y privacidad. No incluye la contraseña ni las claves de IA. Los archivos originales se descargan desde Documentos.
- **Eliminar**: la cuenta y todo lo suyo, con la contraseña. No se puede deshacer. Las copias de seguridad que hayas hecho no se tocan.
- Al usar un proveedor de IA externo, los datos que consulte el agente salen hacia ese proveedor. Con un modelo local no salen del equipo.

## Límites conocidos

- La copia de seguridad es un archivo sin cifrar con todos los datos. Guárdalo en un sitio protegido.
- La prueba de capacidades mide si un modelo resiste un engaño sencillo. Superarla no garantiza que resista todos: la protección es la aprobación.
- No hay verificación en dos pasos, ni recuperación de contraseña por correo.
- Quien conozca un correo puede bloquear su acceso 15 minutos fallando a propósito.
- Los documentos y registros no se cifran dentro de la base de datos. Cifra el disco del servidor.
- `npm audit` señala cuatro avisos moderados en `drizzle-kit`, una herramienta de desarrollo. Afectan al servidor de desarrollo de una versión antigua de esbuild, que este proyecto no usa.
