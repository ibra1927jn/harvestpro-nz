/**
 * saveFile — guarda un fichero en el dispositivo (enlace de descarga del navegador).
 *
 * En la app de Android no se puede: el WebView ignora esos enlaces y window.print() sin
 * dar error, y las pantallas decían «descargado». Ahí falla, y las pantallas ponen
 * <SaveInBrowser> en lugar del botón.
 */
import { isNativePlatform } from '@/services/native-scanner.service';

export const canSaveFiles = (): boolean => !isNativePlatform();

export function saveFile(content: string, filename: string, type: string): void {
    if (!canSaveFiles()) throw new Error('The Android app cannot save files');
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
