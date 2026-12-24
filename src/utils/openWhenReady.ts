import { isNativePlatform } from '@/services/native-scanner.service';

/**
 * Abre en otra pestaña una dirección que aún hay que pedir (un enlace firmado). La
 * pestaña se abre vacía en el propio toque: con señal lenta, si se abre al llegar el
 * enlace, el navegador ya no lo ve como un toque y la bloquea sin decir nada.
 * Devuelve false si está bloqueada; si no hay enlace, cierra la pestaña y lanza.
 */
export async function openWhenReady(getUrl: () => Promise<string>): Promise<boolean> {
  if (isNativePlatform()) {
    // En la app de Android lo abre el sistema: una pestaña vacía no le vale
    window.open(await getUrl(), '_blank', 'noopener');
    return true;
  }
  // Sin 'noopener': con él devuelve null aunque se abra
  const tab = window.open('', '_blank');
  if (!tab) return false;
  tab.opener = null;
  try {
    tab.location.href = await getUrl();
    return true;
  } catch (error) {
    tab.close();
    throw error;
  }
}
