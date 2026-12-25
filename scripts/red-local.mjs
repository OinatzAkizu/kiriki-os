// Muestra la dirección de este ordenador en la red de casa y abre la página con el código QR. No cambia nada.
// Uso: node scripts/red-local.mjs   (no necesita instalar dependencias)
import { networkInterfaces } from 'node:os';

const PORT = process.env.KIRIKI_PORT ?? '3000';
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
// Adaptadores que crean Docker, WSL, las máquinas virtuales y las VPN: desde el móvil no llevan a ninguna parte.
const VIRTUAL = /vethernet|wsl|docker|hyper-v|virtualbox|vmware|vmnet|tailscale|zerotier|wireguard|^br-|^veth|^tun|^utun|loopback/i;
const REAL = /wi-?fi|wlan|wl|ethernet|^en|^eth/i;

const found = Object.entries(networkInterfaces())
  .flatMap(([name, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal && PRIVATE.test(a.address) && !VIRTUAL.test(name)).map((a) => ({ name, ip: a.address })))
  .sort((a, b) => Number(REAL.test(b.name)) - Number(REAL.test(a.name)));

if (!found.length) {
  console.log('No se ha encontrado ninguna conexión de red local. Comprueba que el ordenador está conectado a la wifi.');
  process.exit(1);
}
console.log('\nDirecciones de este ordenador en la red local:\n');
for (const { name, ip } of found) {
  const url = `http://${ip}:${PORT}`;
  const open = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(2500) }).then((r) => r.ok, () => false);
  console.log(`  ${url}   (${name})`);
  console.log(open ? '    KIRIKI responde aquí.' : `    KIRIKI no responde aquí: el acceso por red local está desactivado, que es lo normal.\n    Para activarlo pon KIRIKI_LAN_IP=${ip} en .env y arranca con docker-compose.red-local.yml (docs/ACCESO-MOVIL.md).`);
  console.log(`    Código QR: http://localhost:${PORT}/configuracion?vista=movil&direccion=${encodeURIComponent(url)}\n`);
}
console.log('Por red local la conexión no va cifrada: no se puede instalar la aplicación ni recibir avisos. Para el uso diario, Tailscale.\n');
