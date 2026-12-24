import { bucketLane } from './bucket-upload.service';
import { messageOutbox } from './message-outbox.service';
import { syncService } from './sync.service';

/** Todo lo que espera en este móvil, ya: cubetas, cambios y mensajes. No falla: lo que no pasa sigue esperando */
export const sendEverything = (): Promise<unknown> =>
    Promise.all([bucketLane.send(), syncService.processQueue(), messageOutbox.flush()]);
