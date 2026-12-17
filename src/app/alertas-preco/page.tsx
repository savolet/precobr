import { redirect } from 'next/navigation';

// Unificada: os limites ficam em Configurar Alertas e os alertas disparados na Central de Alertas.
export default function AlertasPrecoRedirectPage() {
  redirect('/configurar-alertas');
}
