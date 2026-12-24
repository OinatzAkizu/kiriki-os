import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth/form';
import { currentUser, signupsOpen } from '@/server/auth';

export const metadata = { title: 'Crear cuenta' };
export default async function Register() {
  if (await currentUser()) redirect('/');
  if (!(await signupsOpen())) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="max-w-sm"><h1 className="text-xl">El registro está cerrado</h1><p className="mt-1 text-sm text-text-2">Esta instalación ya tiene propietario. Para admitir más cuentas, quien la administra debe activar KIRIKI_ALLOW_SIGNUPS.</p><Link href="/entrar" className="mt-4 inline-block text-sm underline underline-offset-2">Ir a entrar</Link></div></main>;
  return <AuthForm mode="register" canRegister />;
}
