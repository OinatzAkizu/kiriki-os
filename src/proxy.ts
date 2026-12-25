import { NextResponse, type NextRequest } from 'next/server';

/** Cabeceras de seguridad. Cada página lleva un nonce: solo se ejecutan los scripts de la propia aplicación. */
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === 'development';
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "font-src 'self'", `connect-src 'self'${dev ? ' ws:' : ''}`, "object-src 'none'", "worker-src 'self'", "manifest-src 'self'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('content-security-policy', csp);
  res.headers.set('x-content-type-options', 'nosniff');
  res.headers.set('referrer-policy', 'same-origin');
  // Quien ha entrado por HTTPS (Tailscale) no vuelve a hacerlo sin cifrar.
  if (req.headers.get('x-forwarded-proto') === 'https') res.headers.set('strict-transport-security', 'max-age=31536000');
  res.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  return res;
}
export const config = { matcher: ['/((?!api|_next/static|_next/image|icon.svg|sw.js|manifest.webmanifest|iconos/).*)'] };
