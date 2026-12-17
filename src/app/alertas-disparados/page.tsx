import { redirect } from 'next/navigation';

// Unificada: a lista de alertas disparados é a Central de Alertas.
export default function AlertasDisparadosRedirectPage() {
  redirect('/alertas');
}
