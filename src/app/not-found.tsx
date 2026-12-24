import Link from 'next/link';

export default function NotFound() {
  return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-xl">Esta página no existe</h1><p className="mt-1 text-text-2">Comprueba la dirección.</p><Link href="/" className="mt-4 inline-block underline">Ir a KIRIKI OS</Link></div></main>;
}
