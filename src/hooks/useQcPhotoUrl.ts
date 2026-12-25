/**
 * Fotos de QC en bucket privado (migración 20261018000000).
 * En qc_inspections.photo_url se guarda la ruta del fichero ("orchard/fecha/uuid.webp").
 * Las inspecciones antiguas guardaban el enlace público; de ese enlace se saca la ruta.
 * Cada foto se baja una vez y se queda en el móvil (photoCache.ts).
 */
import { loadPhoto } from '@/services/photoCache';
import { useSignedUrl, type SignedUrl } from './useSignedUrl';

export const QC_PHOTOS_BUCKET = 'qc-photos';
const PUBLIC_MARKER = `/storage/v1/object/public/${QC_PHOTOS_BUCKET}/`;

/** Ruta dentro del bucket a partir de lo guardado (ruta nueva o enlace público antiguo) */
export function qcPhotoPath(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const i = stored.indexOf(PUBLIC_MARKER);
  if (i >= 0) return decodeURIComponent(stored.slice(i + PUBLIC_MARKER.length).split('?')[0]);
  if (/^https?:\/\//i.test(stored) || stored.startsWith('data:') || stored.startsWith('blob:'))
    return null;
  return stored.replace(/^\/+/, '');
}

const loadQcPhoto = (path: string, fresh: boolean) => loadPhoto(QC_PHOTOS_BUCKET, path, fresh);

/** Enlace para mostrar la foto (null mientras carga o si no hay acceso) */
export function useQcPhotoUrl(stored: string | null | undefined): SignedUrl {
  const path = qcPhotoPath(stored);
  const signed = useSignedUrl(path, loadQcPhoto);
  // Enlaces que no son del bucket (datos de prueba, blob local): se muestran tal cual
  return path || !stored || stored.includes(PUBLIC_MARKER) ? signed : { ...signed, url: stored };
}
