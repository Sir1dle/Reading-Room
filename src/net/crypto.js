// Keys and encryption for the room. The room code protects the introduction, after which each friend shares a separate key with the host.
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ROUNDS = 300000;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };

const hex = bytes => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
const toText = bytes => btoa(String.fromCharCode(...bytes));
const toBytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
const aesKey = bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

export const canEncrypt = () => Boolean(globalThis.crypto?.subtle);

export async function openCode(code) {
    const plain = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const base = await crypto.subtle.importKey('raw', encoder.encode(plain), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode('the-reading-room-1'), iterations: ROUNDS }, base, 512);
    const bytes = new Uint8Array(bits);
    return { topic: `reading-room/${hex(bytes.slice(0, 16))}`, key: await aesKey(bytes.slice(16, 48)), salt: bytes.slice(48) };
}

export async function createPair() {
    const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveBits']);
    const shown = toText(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    return {
        shown,
        // The room's salt goes in as well, so only someone who knows the code can end up with the same key.
        async join(other, salt) {
            const theirs = await crypto.subtle.importKey('raw', toBytes(other), CURVE, false, []);
            const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, pair.privateKey, 256);
            const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
            return aesKey(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: encoder.encode('player') }, base, 256));
        },
    };
}

// "way" says who is speaking, so a message cannot be sent back to its writer as if it came from the other side.
export async function seal(key, way, value) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(way) }, key, encoder.encode(JSON.stringify(value)));
    const bytes = new Uint8Array(12 + data.byteLength);
    bytes.set(iv);
    bytes.set(new Uint8Array(data), 12);
    return bytes;
}

// Gives null for anything that was not written with this key.
export async function unseal(key, way, bytes) {
    try {
        const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: encoder.encode(way) }, key, bytes.slice(12));
        return JSON.parse(decoder.decode(data));
    } catch {
        return null;
    }
}
