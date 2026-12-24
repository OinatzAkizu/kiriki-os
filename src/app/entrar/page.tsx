import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth/form';
import { currentUser, signupsOpen } from '@/server/auth';

export const metadata = { title: 'Entrar' };
export default async function Login() {
  if (await currentUser()) redirect('/');
  return <AuthForm mode="login" canRegister={await signupsOpen()} />;
}
