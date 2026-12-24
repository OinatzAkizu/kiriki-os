import '@fontsource-variable/inter';
import '@fontsource-variable/geist-mono';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { currentUser } from '@/server/auth';

export const metadata: Metadata = { title: { default: 'KIRIKI OS', template: '%s | KIRIKI OS' }, description: 'Sistema operativo personal con agentes de IA.', robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#fafafb' }, { media: '(prefers-color-scheme: dark)', color: '#0c1015' }] };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(() => null);
  return <html lang="es" data-theme={user?.preferences.theme ?? 'dark'} suppressHydrationWarning><body>{children}</body></html>;
}
