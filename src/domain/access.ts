/** Cómo se llega a KIRIKI desde otro dispositivo. */
export type Reach = 'private' | 'lan' | 'local';

const LAN = /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

/**
 * Limpia una dirección escrita a mano. Fuera de la red de casa solo se admite HTTPS:
 * por HTTP la contraseña viajaría a la vista de cualquiera.
 */
export function accessAddress(raw: string): { url: string; reach: Reach } | null {
  const s = raw.trim();
  if (!s) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `${LAN.test(s.split(/[:/]/)[0]!) ? 'http' : 'https'}://${s}`); } catch { return null; }
  if (u.username || u.password || !u.hostname.includes('.') && !LOCAL.test(u.hostname)) return null;
  if (LOCAL.test(u.hostname)) return { url: u.origin, reach: 'local' };
  if (u.protocol === 'https:') return { url: u.origin, reach: 'private' };
  return u.protocol === 'http:' && LAN.test(u.hostname) ? { url: u.origin, reach: 'lan' } : null;
}

/** Nombre corto de un dispositivo a partir de lo que declara su navegador. Orienta, no identifica. */
export function deviceName(ua: string | null): { name: string; mobile: boolean } {
  const s = ua ?? '';
  const os = /Android/.test(s) ? 'Android' : /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Windows/.test(s) ? 'Windows' : /Mac OS X/.test(s) ? 'Mac' : /Linux|CrOS/.test(s) ? 'Linux' : null;
  const app = /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Edg/.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Firefox|FxiOS/.test(s) ? 'Firefox' : /Chrome|CriOS/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : null;
  return { name: [app, os && `en ${os}`].filter(Boolean).join(' ') || 'Dispositivo sin identificar', mobile: /Android|iPhone|iPad|Mobile/.test(s) };
}
