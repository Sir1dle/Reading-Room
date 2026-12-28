// Helpers for reading what the AI sends back. Anything missing or odd falls back to something safe.
export const list = value => (Array.isArray(value) ? value : []);
export const text = (value, max) => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function whole(value, min, max, fallback) {
    const number = Number(value);
    if (value === null || value === '' || !Number.isFinite(number)) return fallback;
    return Math.round(Math.min(max, Math.max(min, number)));
}

export function readJson(reply, problem) {
    if (reply && typeof reply === 'object') return reply;
    const source = String(reply ?? '');
    try {
        return JSON.parse(source.slice(source.indexOf('{'), source.lastIndexOf('}') + 1));
    } catch {
        throw new Error(problem);
    }
}
