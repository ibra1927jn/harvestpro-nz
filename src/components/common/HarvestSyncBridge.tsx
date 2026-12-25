import { useEffect } from 'react';
import { bucketLane } from '@/services/bucket-upload.service';
import { sendEverything } from '@/services/sendNow';
import { useHarvestStore } from '@/stores/useHarvestStore';
import type { ScannedBucket } from '@/stores/storeTypes';

const waiting = (buckets: ScannedBucket[]): number => buckets.filter(b => !b.synced && !b.failed).length;

/**
 * Cuándo se envía lo que espera en el móvil, mientras hay alguien dentro.
 *
 * Las cubetas, al entrar, al volver la conexión y al escanear; lo que no pasa se repite
 * solo, esperando cada vez más (sendLane). Con señal floja nada avisa de que ha mejorado:
 * al desbloquear el móvil sale todo sin esperar.
 */
export const HarvestSyncBridge = () => {
    useEffect(() => {
        const onOnline = () => { void bucketLane.send(); };
        const onVisible = () => {
            if (document.visibilityState === 'visible') void sendEverything();
        };
        window.addEventListener('online', onOnline);
        document.addEventListener('visibilitychange', onVisible);
        // Recién escaneadas, o guardadas en el móvil y leídas ahora
        const unsubscribe = useHarvestStore.subscribe((now, before) => {
            if (now.buckets !== before.buckets && waiting(now.buckets) > waiting(before.buckets)) bucketLane.soon();
            // Hasta saber el puesto y el huerto de quien entra, lo que dejó otra persona no sale
            if (now.currentUser !== before.currentUser) void bucketLane.send();
        });
        bucketLane.start();
        return () => {
            window.removeEventListener('online', onOnline);
            document.removeEventListener('visibilitychange', onVisible);
            unsubscribe();
            bucketLane.stop();
        };
    }, []);

    return null;
};
