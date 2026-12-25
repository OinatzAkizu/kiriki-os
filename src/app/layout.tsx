import '@fontsource-variable/inter';
import '@fontsource-variable/geist-mono';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { currentUser } from '@/server/auth';

/** Pantallas de arranque de iOS: solo las usa si coinciden con el tamaño exacto del teléfono. Android compone la suya con el manifiesto. */
const SPLASH: [number, number, number][] = [[375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3]];

export const metadata: Metadata = {
  title: { default: 'KIRIKI OS', template: '%s | KIRIKI OS' }, description: 'Sistema operativo personal con agentes de IA.', robots: { index: false, follow: false },
  icons: { icon: '/icon.svg', apple: '/iconos/apple-180.png' }, formatDetection: { telephone: false },
  appleWebApp: { capable: true, title: 'KIRIKI', statusBarStyle: 'default', startupImage: SPLASH.map(([w, h, r]) => ({ url: `/iconos/arranque/${w * r}x${h * r}.png`, media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)` })) },
};
export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#fafafb' }, { media: '(prefers-color-scheme: dark)', color: '#0c1015' }],
  viewportFit: 'cover',
  // El teclado encoge la página en vez de taparla: el botón de guardar sigue a la vista.
  interactiveWidget: 'resizes-content',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(() => null);
  return <html lang="es" data-theme={user?.preferences.theme ?? 'dark'} suppressHydrationWarning><body>{children}</body></html>;
}
