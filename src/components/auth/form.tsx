'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, ApiError } from '../api';
import { FieldShell } from '../records/form';
import { Logo } from '../shell/nav';
import { Button } from '../ui/button';
import { ErrorNote } from '../ui/display';

export function AuthForm({ mode, canRegister }: { mode: 'login' | 'register'; canRegister: boolean }) {
  const signup = mode === 'register';
  const [v, setV] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setFailure('');
    try {
      await api(`/api/auth/${mode}`, 'POST', signup ? { ...v, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : { email: v.email, password: v.password });
      window.location.assign('/');
    } catch (x) {
      const f = x instanceof ApiError ? x.fields : {};
      setErrors(f);
      if (!Object.keys(f).some((k) => k in v)) setFailure((x as Error).message);
      setBusy(false);
    }
  };
  const input = (k: keyof typeof v, label: string, type: string, auto: string, help?: string) => <FieldShell id={k} label={label} required error={errors[k]} help={help}><input id={k} name={k} type={type} autoComplete={auto} required aria-invalid={!!errors[k]} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className="input !h-10" /></FieldShell>;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.8fr)]">
      <section className="hidden flex-col justify-between border-r border-line bg-panel p-10 lg:flex">
        <p className="flex items-center gap-2 text-sm font-[620]"><Logo />KIRIKI OS</p>
        <div className="max-w-[26rem]"><p className="text-2xl tracking-[-0.02em] text-balance">Tu dinero, tus partidos, tus proyectos y tu tiempo, en el mismo sitio.</p><p className="mt-3 text-base text-text-2">Los agentes trabajan con tus datos reales y te piden permiso antes de cambiar algo importante.</p></div>
        <p className="text-xs text-text-3">Tus datos se guardan en esta instalación.</p>
      </section>
      <section className="grid place-items-center p-6">
        <form method="post" onSubmit={submit} noValidate className="w-full max-w-[340px] space-y-4">
          <div className="lg:hidden"><Logo size={28} /></div>
          <h1 className="text-xl tracking-[-0.015em]">{signup ? 'Crea tu cuenta' : 'Entra en KIRIKI OS'}</h1>
          {failure && <ErrorNote>{failure}</ErrorNote>}
          {signup && input('name', 'Nombre', 'text', 'name')}
          {input('email', 'Correo', 'email', 'email')}
          {input('password', 'Contraseña', 'password', signup ? 'new-password' : 'current-password', signup ? 'Al menos 10 caracteres.' : undefined)}
          <Button type="submit" variant="primary" busy={busy} className="!h-10 w-full">{signup ? 'Crear cuenta' : 'Entrar'}</Button>
          <p className="text-sm text-text-2">{signup ? <>¿Ya tienes cuenta? <Link href="/entrar" className="text-text underline underline-offset-2">Entra</Link></> : canRegister ? <>¿Es la primera vez? <Link href="/registro" className="text-text underline underline-offset-2">Crea tu cuenta</Link></> : 'El registro está cerrado en esta instalación.'}</p>
        </form>
      </section>
    </main>
  );
}
