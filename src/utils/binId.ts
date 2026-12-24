/**
 * Id de un bin a partir de su huerto y su pegatina (UUID v5). Dos móviles sin
 * cobertura que escanean la misma pegatina nueva dan de alta el mismo bin, y las
 * cubetas de los dos apuntan a él. Con un id al azar salían dos bins iguales.
 */
import { safeUUID } from './uuid';

/** Espacio de nombres propio de los bins (fijo: cambiarlo cambia todos los ids) */
const BIN_NAMESPACE = 'b1f6c0de-6a1e-5c0b-9d3e-2f7a4c8e1b90';

const hexToBytes = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map(h => parseInt(h, 16)));

export async function binIdFor(orchardId: string, binCode: string): Promise<string> {
    // Sin contexto seguro (http en la red local) no hay SHA: id al azar, como antes
    if (!globalThis.crypto?.subtle) return safeUUID();
    const name = new TextEncoder().encode(`${orchardId}/${binCode.trim()}`);
    const input = new Uint8Array(16 + name.length);
    input.set(hexToBytes(BIN_NAMESPACE.replace(/-/g, '')));
    input.set(name, 16);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', input)).slice(0, 16);
    hash[6] = (hash[6] & 0x0f) | 0x50; // versión 5
    hash[8] = (hash[8] & 0x3f) | 0x80; // variante RFC 4122
    return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('')
        .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
