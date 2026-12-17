import { redirect } from 'next/navigation';

// A Lista de Observação foi unificada com o Monitor de Produtos (mesma lista, mesmos alertas).
// Esta rota fica só para não quebrar links e favoritos antigos.
export default function WatchlistRedirectPage() {
  redirect('/monitorar-produtos');
}
