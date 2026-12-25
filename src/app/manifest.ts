import type { MetadataRoute } from 'next';

/** Lo que Android e iOS leen al instalar: nombre, icono, colores de arranque y accesos directos del icono. */
export default function manifest(): MetadataRoute.Manifest {
  const icon = (name: string, size: number, purpose: 'any' | 'maskable' = 'any') => ({ src: `/iconos/${name}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });
  const shortcut = (name: string, url: string, file: string) => ({ name, url, icons: [{ src: `/iconos/${file}.png`, sizes: '96x96', type: 'image/png' }] });
  return {
    id: '/', name: 'KIRIKI OS', short_name: 'KIRIKI', description: 'Tu dinero, tus partidos, tus proyectos y tu tiempo, en el mismo sitio.', lang: 'es', dir: 'ltr',
    start_url: '/', scope: '/', display: 'standalone', background_color: '#0c1015', theme_color: '#0c1015', categories: ['productivity', 'finance'],
    icons: [icon('icono-192', 192), icon('icono-512', 512), icon('mascara-192', 192, 'maskable'), icon('mascara-512', 512, 'maskable')],
    shortcuts: [
      shortcut('Apuntar un gasto', '/?registrar=gasto', 'atajo-gasto'), shortcut('Apuntar una operación', '/?registrar=operacion', 'atajo-operacion'),
      shortcut('Preguntar a KIRIKI', '/asistente', 'atajo-asistente'), shortcut('Ver la bandeja', '/bandeja', 'atajo-bandeja'),
    ],
  };
}
