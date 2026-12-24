'use client';
import { Button, LinkButton } from '@/components/ui/button';
import { Empty } from '@/components/ui/display';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <Empty title="Esta pantalla no se ha podido cargar" action={<><Button variant="primary" onClick={reset}>Volver a intentarlo</Button><LinkButton href="/">Ir al centro de operaciones</LinkButton></>}>Tus datos no se han modificado. {error.digest && <>Código para el registro del servidor: <span className="font-mono text-xs">{error.digest}</span></>}</Empty>;
}
