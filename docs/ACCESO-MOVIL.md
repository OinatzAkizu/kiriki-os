# KIRIKI OS en el móvil

Es la misma aplicación, con la misma cuenta y la misma base de datos. El ordenador la sirve y el teléfono la abre.

- [Instalarla en el teléfono](#instalarla-en-el-teléfono)
- [Qué ocurre con el ordenador apagado](#tiene-que-estar-encendido-el-ordenador)
- [Por qué Tailscale](#recomendación)
- [Si algo no funciona](#si-algo-no-funciona)

## Instalarla en el teléfono

### 1. En el ordenador, una sola vez

1. Instala [Tailscale](https://tailscale.com/download) y entra con una cuenta (Google, Microsoft, Apple…).
2. Opcional, antes del paso 3: en el panel de Tailscale cambia el nombre del equipo por uno neutro, como `kiriki`. El nombre quedará en un registro público de certificados.
3. Abre una consola y ejecuta (si Windows protesta por permisos, ábrela como administrador):

   ```
   tailscale serve --bg 3000
   ```

   Si pide activar HTTPS, abre el enlace que muestra y acéptalo. Al terminar enseña una dirección como `https://kiriki.nombre-de-red.ts.net`.
4. Abre KIRIKI en el ordenador, ve a **Configuración → Móvil y dispositivos**, pega esa dirección y pulsa **Guardar dirección**. Aparece un código QR.

Usa siempre `serve`. La orden `funnel` publicaría la aplicación en internet.

### 2. En el teléfono

1. Instala **Tailscale** desde la tienda, entra con **la misma cuenta** y activa la conexión.
2. Escanea el código QR con la cámara y entra con tu correo y tu contraseña de KIRIKI.
3. Instálala:
   - **Android**: en Chrome, **Configuración → Móvil y dispositivos → Instalar KIRIKI**. Si el botón no aparece, menú de tres puntos → «Instalar aplicación».
   - **iPhone y iPad**: en Safari, Compartir → «Añadir a pantalla de inicio».
4. Ábrela desde su icono. Si quieres avisos, en esa misma página pulsa **Activar avisos** y después **Enviar prueba**.

Manteniendo pulsado el icono en Android salen los accesos directos: gasto, operación, asistente y bandeja.

### Para dejar de usarlo

`tailscale serve reset` retira el acceso. En **Móvil y dispositivos** puedes cerrar la sesión de un teléfono perdido; después cambia la contraseña y quita ese teléfono del panel de Tailscale.

## Si algo no funciona

| Qué ves | Qué hacer |
| --- | --- |
| «No se puede llegar a KIRIKI» | Comprueba que el ordenador está encendido, que Docker está en marcha y que Tailscale está activado en el teléfono |
| No aparece «Instalar» | La dirección debe empezar por `https`. En Android usa Chrome |
| «Hay una versión nueva» | Pulsa **Actualizar**. Lo que estés escribiendo se conserva |
| No llegan avisos | Pulsa **Enviar prueba**. En Android revisa el permiso de notificaciones de KIRIKI y el ahorro de batería. En iPhone solo funcionan con la aplicación instalada, desde iOS 16.4 |

## Solo en la wifi de casa, sin Tailscale

Está desactivado. Sirve para una prueba, no para el día a día: **la contraseña y los datos viajan sin cifrar**, no se puede instalar la aplicación y no hay avisos. La base de datos y los modelos de IA siguen sin salir del ordenador.

1. `node scripts/red-local.mjs` muestra la dirección del ordenador y un enlace a su código QR.
2. Escribe en `.env` `KIRIKI_LAN_IP=` con esa dirección, sin puerto.
3. Arranca con `docker compose -f docker-compose.yml -f docker-compose.red-local.yml up -d`.

El cortafuegos de Windows puede preguntar: acéptalo solo en redes privadas. Para cerrarlo, arranca otra vez sin el segundo archivo.

# Análisis y comparación

Hecho el 25 de diciembre de 2026 leyendo la configuración del ordenador, sin cambiar nada.

## Recomendación

**Tailscale**, en casa y fuera. Es una red privada entre tus dispositivos: gratuita para uso personal, sin abrir puertos del router y con HTTPS. KIRIKI OS no queda publicado en internet: solo lo ven los dispositivos que tú añades.

El acceso directo por Wi-Fi queda como alternativa opcional y desactivada, porque por esa vía el móvil no puede instalar la aplicación.

## Cómo está hoy

| Elemento | Situación | Consecuencia |
| --- | --- | --- |
| KIRIKI OS | Escucha solo en el propio ordenador (`127.0.0.1:3000`) | Ningún otro dispositivo puede entrar. No hace falta cambiarlo para usar Tailscale |
| Base de datos de KIRIKI | Sin puerto publicado | Correcto: solo la ve la aplicación |
| Ollama | Escucha solo en el propio ordenador (`127.0.0.1:11434`) | Correcto: el móvil no habla con Ollama, habla con KIRIKI OS |
| Dirección en la Wi-Fi | Asignada por el router, puede cambiar | Un código QR con esa dirección puede dejar de servir |
| Perfil de la red Wi-Fi | «Pública» en Windows | Recomendable pasarla a «Privada» solo si es la de casa |
| Suspensión del ordenador | Desactivada por inactividad | Bien. Cerrar la tapa puede suspenderlo igualmente |
| Tailscale y Cloudflare | No instalados | Hay que instalar lo que elijas |

## Por qué la Wi-Fi directa no basta

Un navegador solo permite instalar una aplicación web, usar su Service Worker y recibir notificaciones si la dirección es HTTPS (o el propio equipo). Una dirección como `http://192.168.x.x:3000` no lo es. Además, por HTTP tu contraseña y tus datos viajan sin cifrar por la Wi-Fi.

Con Tailscale, estando en casa la conexión suele ir directa entre el móvil y el ordenador, así que no se pierde velocidad y se usa siempre la misma dirección.

## Comparación

| | Tailscale | Cloudflare Tunnel + Access | Servidor en la nube |
| --- | --- | --- | --- |
| Coste | 0 € (plan Personal, uso no comercial) | 0 € el servicio (menos de 50 usuarios), más un dominio propio | Desde unos 6 € al mes más impuestos en un servidor pequeño, más copias |
| Quién puede llegar a la puerta | Solo tus dispositivos | Cualquiera ve la pantalla de acceso de Cloudflare | Cualquiera ve la pantalla de entrada de KIRIKI OS |
| Quién puede leer el tráfico | Nadie en medio: cifrado de extremo a extremo | Cloudflare descifra y vuelve a cifrar | El proveedor del servidor aloja tus datos |
| Puertos del router | Ninguno | Ninguno | No aplica |
| Dificultad | Baja: instalar en dos sitios y entrar con la misma cuenta | Media: dominio, túnel y reglas de acceso | Alta: servidor, HTTPS, actualizaciones, copias y vigilancia |
| Necesita aplicación en el móvil | Sí, Tailscale | No | No |
| Ordenador encendido | Sí | Sí | No |
| Modelos de Ollama | Funcionan | Funcionan | No: harían falta un proveedor de pago o un servidor mucho más caro |

Los precios de servidor proceden de fuentes de terceros y cambian; habría que confirmarlos antes de contratar.

## Tiene que estar encendido el ordenador

**Sí**, con Tailscale y con Cloudflare. El ordenador es el servidor: guarda la base de datos y ejecuta los agentes.

| Situación | Qué ocurre |
| --- | --- |
| Encendido, con Docker en marcha | Todo funciona desde el móvil, también los modelos locales |
| Suspendido, apagado o sin internet | La aplicación se abre y avisa de que no hay conexión. No muestra datos guardados, por privacidad |
| Un agente estaba trabajando al apagarse | Al volver, retoma la ejecución desde el último paso confirmado |
| Una automatización tocaba mientras estaba apagado | Se ejecuta una vez al volver, aunque se haya saltado varias citas |
| Ollama cerrado y KIRIKI OS en marcha | Puedes consultar y registrar datos. Los agentes avisan de que no pueden conectar con el modelo |

Los modelos locales se ejecutan en el ordenador, nunca en el móvil. Para usar agentes con el ordenador apagado haría falta un servidor permanente y un proveedor de IA comercial, y tus datos saldrían de casa.

## Qué se publica y qué no

- La dirección será del tipo `https://equipo.nombre-de-red.ts.net`. Los certificados HTTPS quedan en un registro público, así que **el nombre del equipo será visible**. No da acceso a nada.
- **Funnel**, la función de Tailscale que publica en internet, no se usa. Conviene dejarla desactivada.
- La contraseña de KIRIKI OS se sigue pidiendo. Tailscale es una segunda barrera, no un sustituto.

## Fuentes

- Tailscale: [precios](https://tailscale.com/pricing), [Serve](https://tailscale.com/kb/1312/serve), [HTTPS y registro público](https://tailscale.com/kb/1153/enabling-https)
- Cloudflare: [planes](https://www.cloudflare.com/plans/sase-zero-trust.md)
- Servidor: [análisis de precios de Hetzner](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/)
- Requisitos de instalación: [MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
