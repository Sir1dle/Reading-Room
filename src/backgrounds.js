// The picture behind the roleplay: one of the app's backgrounds, an uploaded one, or a painted one.
import { extensionOf, paint, readFile } from './painter.js';
import { getStoryChoices, saveSettings } from './settings.js';

const context = () => globalThis.SillyTavern?.getContext?.() ?? null;

const addressOf = file => globalThis.__TAURITAVERN_BACKGROUND_PATH__?.(file) ?? `/backgrounds/${encodeURIComponent(file)}`;

// Every background in the app: { file, thumb }.
export async function getBackgrounds() {
    const ctx = context();
    if (!ctx) return [];
    const response = await fetch('/api/backgrounds/all', { method: 'POST', headers: ctx.getRequestHeaders(), body: '{}' });
    if (!response.ok) throw new Error('The backgrounds could not be loaded.');
    const { images = [] } = await response.json();
    return images
        .map(item => (typeof item === 'string' ? item : item?.filename))
        .filter(file => file && !/\.(mp4|webm)$/i.test(file))
        .map(file => ({ file, thumb: ctx.getThumbnailUrl?.('bg', file) ?? addressOf(file) }));
}

// The address of the chosen background, or empty for the library.
export function getBackground(key) {
    const { file, src } = getStoryChoices(key).background;
    return file ? addressOf(file) : src;
}

export function setBackground(key, { file = '', src = '' } = {}) {
    getStoryChoices(key).background = { file, src };
    saveSettings();
}

// Adds a picture to the app's own backgrounds and uses it.
export async function addBackground(key, blob) {
    if (!blob.type.startsWith('image/')) throw new Error('Choose a picture file.');
    const ctx = context();
    if (!ctx) {
        setBackground(key, { src: await readFile(blob) });
        return;
    }
    const body = new FormData();
    body.append('avatar', blob, `reading-room-${Date.now()}.${extensionOf(blob)}`);
    const response = await fetch('/api/backgrounds/upload', { method: 'POST', headers: ctx.getRequestHeaders({ omitContentType: true }), body, cache: 'no-cache' });
    const file = response.ok ? (await response.text()).trim() : '';
    if (!file) throw new Error('The background could not be saved.');
    setBackground(key, { file });
}

export async function paintBackground(key, words) {
    await addBackground(key, await paint(`${words}. Wide establishing view of the place itself, painterly illustration, atmospheric light, rich detail, no people, no text`, 'wide'));
}
