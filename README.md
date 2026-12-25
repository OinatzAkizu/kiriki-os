# KIRIKI OS

Sistema operativo personal con agentes de IA. Reúne finanzas, trading, arbitraje, proyectos, negocios y productividad en una sola base de datos, y un coordinador, KIRIKI, que consulta esos datos y reparte el trabajo entre especialistas.

Versión actual: **0.1.2**. Qué cambia y qué limitaciones tiene: [CHANGELOG.md](CHANGELOG.md). Qué viene después: [docs/ROADMAP.md](docs/ROADMAP.md).

## La forma más rápida

Solo necesitas [Docker Desktop](https://www.docker.com/products/docker-desktop/) abierto.

- **Windows**: doble clic en `INICIAR.bat`.
- **macOS y Linux**: `./iniciar.sh`

La primera vez crea las claves en `.env`, prepara la base de datos y tarda unos minutos. **Guarda ese archivo**: contiene la contraseña de la base de datos y la clave de cifrado. Para parar, `docker compose down`; tus datos se conservan. No uses `docker compose down -v`: los borra.

## En el teléfono

Es la misma aplicación, con tus mismos datos. Se instala desde el navegador, sin tiendas, y el ordenador tiene que estar encendido. Pasos: [docs/ACCESO-MOVIL.md](docs/ACCESO-MOVIL.md).

## Instalarlo sin Docker: qué necesitas

- Node.js 22 o superior
- PostgreSQL 15 o superior (desarrollado y probado con la 16)
- Opcional: una clave de un proveedor de IA, o un modelo local como Ollama. Sin IA funciona todo menos la conversación libre.

## Instalación

```bash
npm ci
cp .env.example .env
```

Crea la base de datos (o usa una que ya tengas y ajusta `DATABASE_URL` en `.env`):

```bash
sudo -u postgres psql -c "create role kiriki login password 'kiriki'" -c "create database kiriki owner kiriki"
```

Genera la clave de cifrado y pégala en `KIRIKI_ENCRYPTION_KEY`:

```bash
openssl rand -base64 32
```

Prepara las tablas y arranca:

```bash
npm run db:migrate
npm run dev                      # desarrollo
npm run build && npm start       # producción
```

Abre <http://localhost:3000>. La primera persona que se registra crea su cuenta; después el registro se cierra, salvo que pongas `KIRIKI_ALLOW_SIGNUPS=true`.

En la bienvenida puedes abrir la **demostración**. Es un entorno aparte con datos inventados: una banda lo recuerda en todas las pantallas, nada de lo que hagas ahí toca tus registros y se borra entero con un clic.

## Empezar con datos reales

1. Crea tus cuentas con el saldo que tienen **hoy**. Los movimientos anteriores a esa fecha se guardan, pero no vuelven a sumar.
2. Añade los ingresos y gastos fijos. Cuando registres el pago de uno, enlázalo con su fijo: así deja de esperarlo.
3. Si usas Trading, anota el capital y la regla de riesgo con su fecha antes de registrar operaciones.
4. Haz una copia de seguridad, y repítela con frecuencia.

## Copias de seguridad

Con Docker, desde la carpeta del proyecto. Sirve igual en Windows, macOS y Linux:

```bash
docker compose exec db pg_dump -U kiriki -Fc -f /tmp/kiriki.dump kiriki
docker compose cp db:/tmp/kiriki.dump ../kiriki.dump
```

La copia queda junto a la carpeta del proyecto, no dentro. Guárdala con una copia de `.env` fuera del equipo. El archivo contiene todos tus datos sin cifrar.

Para restaurarla. **Sustituye todo lo que haya ahora**:

```bash
docker compose stop app
docker compose cp ../kiriki.dump db:/tmp/kiriki.dump
docker compose exec db dropdb -U kiriki --if-exists kiriki
docker compose exec db createdb -U kiriki kiriki
docker compose exec db pg_restore -U kiriki -d kiriki --exit-on-error /tmp/kiriki.dump
docker compose start app
```

## Actualizar

Haz antes una copia de seguridad. Después descarga la versión nueva y vuelve a construir:

```bash
docker compose up --build -d
```

Las tablas se adaptan al arrancar y tus datos se conservan. Lee en el [CHANGELOG](CHANGELOG.md) qué cambia en cada versión.

## Activar la IA

En **Configuración → Modelos de IA**:

| Proveedor | Tipo | Dirección |
| --- | --- | --- |
| Anthropic | Anthropic | No hace falta |
| OpenAI, OpenRouter, Groq, Mistral… | Compatible con OpenAI | La que indique el proveedor, terminada en `/v1` |
| Ollama | Compatible con OpenAI | `http://localhost:11434/v1` |
| LM Studio | Compatible con OpenAI | `http://localhost:1234/v1` |

Pega la clave, pulsa para listar los modelos y elige uno. Puedes asignar un modelo distinto a cada agente.

Después pulsa **Probar capacidades**. Que un modelo conteste no significa que sirva para trabajar con tus datos: la prueba le hace usar herramientas, leer resultados, rellenar un registro, repartir trabajo, corregir errores y respetar permisos. No toca tus datos. Con un servicio de pago consume unas pocas llamadas; con un modelo local puede tardar varios minutos.

| Veredicto | Qué puedes esperar |
| --- | --- |
| Apto para agentes | Ha superado las siete pruebas |
| Apto con límites | Usa herramientas, pero ha fallado en algo. Revisa lo que haga |
| Solo conversación | No lo uses para consultar o cambiar datos |

Con Docker, la dirección de un modelo que corre en tu equipo es `http://host.docker.internal:11434/v1`.

Los modelos en redes privadas se admiten solo mientras el registro está cerrado. Para cambiarlo, usa `KIRIKI_ALLOW_PRIVATE_AI_HOSTS`.

## Docker

```bash
# En .env: POSTGRES_PASSWORD (letras y números) y KIRIKI_ENCRYPTION_KEY
docker compose up --build -d
```

La aplicación queda en <http://localhost:3000>, solo accesible desde el propio equipo. Las tablas se crean o actualizan al arrancar.

## Llevarlo a un servidor

La imagen sirve en cualquier plataforma que ejecute contenedores y ofrezca PostgreSQL. Ten en cuenta:

- Ponlo detrás de un proxy con **HTTPS** que envíe `X-Forwarded-Proto` y `X-Forwarded-Host`. Con ello la cookie de sesión se marca como segura y se puede instalar en el teléfono.
- Las automatizaciones necesitan un proceso encendido. Si la plataforma duerme el servidor web, pon `KIRIKI_INLINE_WORKER=false` y deja `npm run worker` en otro proceso. Ese proceso se ejecuta desde el código del repositorio, no desde la imagen.
- Haz [copias](#copias-de-seguridad) de PostgreSQL. Todo está ahí, documentos incluidos.
- Guarda `KIRIKI_ENCRYPTION_KEY`. Si la pierdes, tendrás que volver a introducir las claves de IA.

## Pruebas

```bash
npm run check        # tipos, estilo y pruebas de dominio y servidor
npm run build && npm run test:e2e
```

Antes de la primera vez, crea sus dos bases de datos, que **se vacían en cada ejecución**, e instala el navegador:

```bash
sudo -u postgres psql -c "create database kiriki_test owner kiriki" -c "create database kiriki_e2e_test owner kiriki"
npx playwright install chromium
```

Las pruebas con agentes hablan con un servidor de IA simulado que solo existe en `tests/`. La aplicación no contiene respuestas inventadas.

## Documentación

- [CHANGELOG.md](CHANGELOG.md): cambios y limitaciones conocidas
- [DESIGN.md](DESIGN.md): sistema de diseño
- [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md): capas, datos y motor de agentes
- [docs/SEGURIDAD.md](docs/SEGURIDAD.md): medidas y límites
- [docs/ACCESO-MOVIL.md](docs/ACCESO-MOVIL.md): instalarlo en el teléfono y acceso desde fuera
- [docs/ROADMAP.md](docs/ROADMAP.md): qué hay y qué falta
- [docs/V0.2.md](docs/V0.2.md): diseño de la próxima versión
