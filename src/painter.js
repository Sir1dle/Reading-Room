// Makes new pictures with the app's Image Generation or the host's own image API, and stores pictures in the app.
import { getSettings } from './settings.js';

const context = () => globalThis.SillyTavern?.getContext?.() ?? null;
const FOLDER = 'Reading Room';
const TIMEOUT_MS = 180000;
const SQUARE = '1024x1024';
const SHAPES = { wide: { size: '1536x1024', width: 1216, height: 832 }, tall: { size: '1024x1536', width: 832, height: 1216 } };

export const canPaint = () => getSettings().paint.use !== 'off';

export const readFile = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result));
    reader.addEventListener('error', () => reject(new Error('The picture could not be read.')));
    reader.readAsDataURL(blob);
});

// Image APIs often refuse calls from a web page. The app can pass those on.
async function reach(url, options = {}) {
    const ask = address => fetch(address, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    try {
        return await ask(url);
    } catch (error) {
        if (error.name === 'TimeoutError') throw new Error('The image API took too long.');
        if (!context()) throw new Error('The image API could not be reached.');
        const response = await ask(`/proxy/${url}`).catch(() => null);
        if (!response || response.status === 404) throw new Error('The image API could not be reached. In plain SillyTavern, "enableCorsProxy" must be on in config.yaml.');
        return response;
    }
}

async function paintWithOwn(prompt, { size }) {
    const { url, key, model } = getSettings().paint;
    const base = url.trim().replace(/\/+$/, '').replace(/\/images\/generations$/i, '');
    if (!base || !model.trim()) throw new Error('The image AI needs both a base URL and a model name. Fill them in under Setup.');
    if (!/^https?:\/\//i.test(base) || !URL.canParse(base)) throw new Error('The base URL of the image AI must start with https:// or http://.');
    const ask = wanted => reach(`${base}/images/generations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(key.trim() ? { Authorization: `Bearer ${key.trim()}` } : {}) },
        body: JSON.stringify({ model: model.trim(), prompt, n: 1, size: wanted }),
    });
    let response = await ask(size);
    // Not every model knows this shape, but nearly all know the square one.
    if (response.status === 400 || response.status === 422) response = await ask(SQUARE);
    const reply = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`The image API answered with an error: ${String(reply?.error?.message ?? reply?.message ?? response.status).slice(0, 200)}`);
    const image = reply?.data?.[0];
    if (image?.b64_json) return (await fetch(`data:image/png;base64,${image.b64_json}`)).blob();
    if (!image?.url) throw new Error('The image API sent no picture.');
    return (await reach(image.url)).blob();
}

async function paintWithApp(prompt, { width, height }) {
    const run = context()?.executeSlashCommandsWithOptions;
    if (!run) throw new Error('This only works inside SillyTavern or TauriTavern.');
    // These characters mean something to the app's command line.
    const plain = prompt.replace(/[|{}"\\\n]/g, ' ');
    const result = await run(`/imagine quiet=true gallery=false width=${width} height=${height} ${plain}`);
    if (!result?.pipe) throw new Error('The app\'s Image Generation made no picture. Check its settings in the Extensions panel.');
    return (await fetch(result.pipe)).blob();
}

// "shape" is wide or tall. Returns the picture as a Blob.
export async function paint(prompt, shape) {
    const { use } = getSettings().paint;
    const blob = await (use === 'own' ? paintWithOwn : paintWithApp)(prompt, SHAPES[shape]);
    if (!blob.type.startsWith('image/') || blob.type.includes('svg')) throw new Error('The image AI did not send a usable picture.');
    return blob;
}

export const extensionOf = blob => ({ 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' })[blob.type] ?? 'png';

// Saves a picture among the app's images and returns its address.
export async function storePicture(blob, name) {
    const data = await readFile(blob);
    const ctx = context();
    if (!ctx) return data;
    const response = await fetch('/api/images/upload', {
        method: 'POST',
        headers: ctx.getRequestHeaders(),
        body: JSON.stringify({ image: data.split(',')[1], format: extensionOf(blob), ch_name: FOLDER, filename: `${name.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 40)}_${Date.now()}` }),
    });
    const { path } = response.ok ? await response.json() : {};
    if (!path) throw new Error('The picture could not be saved.');
    return path.startsWith('/') ? path : `/${path}`;
}
