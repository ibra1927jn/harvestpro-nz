/**
 * Cámara del escáner: el lector nativo de Capacitor si está instalado y, si no, la cámara
 * web (ScannerModal). Dice por qué no se ha leído nada: antes «falta el plugin», «permiso
 * denegado» y «cancelado» eran el mismo null, y en la app de Android no se veía ni la
 * cámara ni un error.
 */

import { logger } from '@/utils/logger';

/** unavailable: el lector nativo no está en esta app · cancelled: la persona lo cerró */
export type NativeScan =
    | { status: 'scanned'; code: string }
    | { status: 'unavailable' | 'denied' | 'cancelled' };

/** Por qué no hay cámara. other: hay una, pero no abre (la usa otra app…) */
export type CameraProblem = 'none' | 'denied' | 'cancelled' | 'other';

interface CapacitorWindow extends Window {
    Capacitor?: {
        isNativePlatform?: () => boolean;
        isPluginAvailable?: (name: string) => boolean;
    };
}

interface BarcodeScannerPlugin {
    checkPermission(opts: { force: boolean }): Promise<{ granted?: boolean }>;
    hideBackground(): unknown;
    showBackground(): unknown;
    startScan(): Promise<{ hasContent: boolean; content?: string }>;
    stopScan(): Promise<unknown>;
}

/** ¿App instalada y con el lector nativo? El plugin no está en el proyecto: hoy, la cámara web */
export function isNativePlatform(): boolean {
    const cap = (window as CapacitorWindow).Capacitor;
    return !!cap?.isNativePlatform?.() && cap.isPluginAvailable?.('BarcodeScanner') !== false;
}

let plugin: BarcodeScannerPlugin | null = null;

async function loadPlugin(): Promise<BarcodeScannerPlugin | null> {
    if (plugin) return plugin;
    try {
        // La concatenación evita que Vite busque un paquete que no está instalado
        const pkg = '@capacitor-community' + '/barcode-scanner';
        plugin = ((await import(/* @vite-ignore */ pkg)) as { BarcodeScanner: BarcodeScannerPlugin }).BarcodeScanner;
    } catch {
        logger.warn('[Scanner] Native scanner not installed: using the web camera');
    }
    return plugin;
}

export async function scanNative(): Promise<NativeScan> {
    const scanner = await loadPlugin();
    if (!scanner) return { status: 'unavailable' };
    try {
        const { granted } = await scanner.checkPermission({ force: true });
        if (!granted) return { status: 'denied' };

        // Fondo transparente: la cámara se ve detrás de la página
        document.body.classList.add('scanner-active');
        scanner.hideBackground();
        const result = await scanner.startScan();
        return result.hasContent && result.content
            ? { status: 'scanned', code: result.content }
            : { status: 'cancelled' };
    } catch (error) {
        logger.error('[Scanner] Native scan failed:', error);
        return { status: 'unavailable' };
    } finally {
        document.body.classList.remove('scanner-active');
        scanner.showBackground();
    }
}

/** Al cerrar el escáner. Sin plugin cargado no hay nada que parar */
export async function stopNativeScan(): Promise<void> {
    try {
        await plugin?.stopScan();
    } catch {
        // Puede no estar escaneando
    }
}

/**
 * Por qué no ha abierto la cámara web. qr-scanner dice «Camera not found» para todo,
 * también con el permiso denegado.
 */
export async function cameraProblem(): Promise<CameraProblem> {
    const media = navigator.mediaDevices as MediaDevices | undefined;
    if (!media?.getUserMedia) return 'none';
    const devices = await media.enumerateDevices().catch(() => []);
    if (!devices.some(d => d.kind === 'videoinput')) return 'none';
    const permission = await navigator.permissions?.query({ name: 'camera' as PermissionName }).then(p => p.state, () => null);
    if (permission === 'denied') return 'denied';
    if (permission === 'prompt') return 'cancelled'; // cerró la pregunta sin contestar
    if (permission === 'granted') return 'other';
    // Sin esa pregunta (WebView de Android, algunos navegadores) lo dice el propio error
    try {
        (await media.getUserMedia({ video: true })).getTracks().forEach(t => t.stop());
        return 'other';
    } catch (e) {
        const name = (e as { name?: string })?.name;
        return name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'none' : 'other';
    }
}

export const nativeScannerService = { isNativePlatform, scanNative, stopNativeScan, cameraProblem };
