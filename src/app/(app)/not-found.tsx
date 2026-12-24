import { LinkButton } from '@/components/ui/button';
import { Empty } from '@/components/ui/display';

export default function NotFound() {
  return <Empty title="Esto ya no existe" action={<LinkButton href="/">Ir al centro de operaciones</LinkButton>}>Puede que se haya eliminado o que el enlace esté incompleto.</Empty>;
}
