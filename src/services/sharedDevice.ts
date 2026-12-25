/**
 * Cerrar sesión en un dispositivo que también usan otros. Vaciarlo entero borraba el
 * trabajo sin subir de quien lo usó antes y cerraba la sesión abierta en otra pestaña.
 * Se carga al cerrar sesión (authActions.ts), no al arrancar.
 */
import { db } from './db';
import { attempt, clearPersonalCopies, OWNER_KEY } from './deviceOwner';
import { belongsTo, bucketsOf, countUnsentWork } from './pendingWork.service';
import { dropPhotos } from './photoCopies';
import { deviceSessions, dropSession, SIGNING_OUT_KEY } from './storedSession';

/**
 * ¿Hay aquí algo de otra persona: su sesión en otra pestaña o trabajo suyo sin subir?
 * Si la base no contesta se da por hecho que sí: borrarla entera tampoco se podría.
 */
export async function isSharedWithOthers(userId: string): Promise<boolean> {
  let shared = true;
  if (deviceSessions().some(s => s.user.id !== userId)) return shared;
  await attempt('the unsent work of others (could not be read)', async () => {
    shared = (await countUnsentWork()) > (await countUnsentWork(userId));
  });
  return shared;
}

/** Borra las colas de esta persona (cierra sesión) y deja las de los demás */
async function deleteWorkOf(userId: string): Promise<void> {
  const mine = belongsTo(userId);
  await db.bucket_queue.bulkDelete(await bucketsOf(userId, db.bucket_queue.toArray()));
  // El archivo de un mensaje lleva su mismo id; el de una inspección va en la acción
  const messages = await db.message_queue.filter(m => mine(m.sender_id)).primaryKeys();
  const files: string[] = [...messages];
  await db.message_queue.bulkDelete(messages);
  for (const table of [db.sync_queue, db.dead_letter_queue]) {
    await table.filter(i => mine(i.owner_id)).each(i => {
      if (typeof i.payload?.photo_file_id === 'string') files.push(i.payload.photo_file_id);
    });
    await table.filter(i => mine(i.owner_id)).delete();
  }
  await db.pending_files.bulkDelete(files);
}

/**
 * Cierra sesión quien comparte el dispositivo: fuera su trabajo, sus copias y sus
 * sesiones, y nada de lo de los demás (ni la sal: sin ella no se descifra lo que espera).
 */
export async function forgetPerson(userId: string): Promise<void> {
  await attempt('the unsent work', () => deleteWorkOf(userId));
  const signedIn = deviceSessions().flatMap(s => (s.user.id === userId ? [] : [s.user.id]));
  if (signedIn.includes(localStorage.getItem(OWNER_KEY) ?? '')) {
    // Las copias son de quien sigue dentro en otra pestaña; las fotos, de los dos
    await attempt('the profile', () => db.auth_cache.delete(userId));
    await attempt('the photos', dropPhotos);
  } else {
    await clearPersonalCopies(signedIn);
  }
  for (const s of deviceSessions()) if (s.user.id === userId) dropSession(s.tabId);
  localStorage.removeItem(SIGNING_OUT_KEY);
}
