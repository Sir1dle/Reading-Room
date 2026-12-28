// Everything that arrives from another player passes through here before it is used.
const MAX_PICTURE = 700000;
const PICTURE_SIZE = 640;

export const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Macros can read the host's own data, so text from friends must not contain any once it reaches the app.
export const cleanWords = (value, max) => cleanText(value, max).replace(/\{(?=\{)/g, '{ ');

// Only real pictures that travel inside the message, so nobody can make the others load an address.
export const cleanPicture = value => (typeof value === 'string' && value.length <= MAX_PICTURE && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : '');

// Found art is loaded from where it was found. No other address is accepted from a host.
export const ART = /^https:\/\/(cdn\.donmai\.us|s4\.anilist\.co)\/[\w./%-]+$/;
export const cleanArt = value => (typeof value === 'string' && ART.test(value) ? value : cleanPicture(value));

// Recorded lines come straight from where wikis keep their files.
const CLIP = /^https:\/\/static\.wikia\.nocookie\.net\/[\w./%()'!,~+-]+\.(ogg|oga|mp3|wav)(\/revision\/latest(\?cb=\d+)?)?$/i;
export const cleanClip = value => (typeof value === 'string' && value.length < 600 && CLIP.test(value) ? value : '');

const MAX_HTML = 200000;
const MAX_NODES = 5000;
const MAX_DEPTH = 40;
const TAGS = new Set(['p', 'br', 'hr', 'b', 'i', 'u', 's', 'em', 'strong', 'q', 'blockquote', 'code', 'pre', 'span', 'div', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'del', 'ins', 'sub', 'sup', 'small', 'details', 'summary', 'ruby', 'rt', 'rp']);
// These go with everything inside them. Other unknown tags only lose the tag and keep their words.
const DROPPED = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math', 'head', 'title', 'textarea', 'select', 'button', 'audio', 'video', 'canvas']);
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|hsl)a?\([\d\s.,%/]+\))$/i;
const STYLES = {
    color: COLOR, 'background-color': COLOR, 'text-align': /^(left|right|center|justify)$/, 'font-style': /^(normal|italic)$/, 'font-weight': /^(normal|bold|[1-9]00)$/,
    'text-decoration-line': /^(none|underline|line-through)$/,
};

// Rebuilds formatted text from a short list of harmless tags and styles, so nothing in it can run, load or cover the screen.
export function cleanHTML(value) {
    if (typeof value !== 'string') return '';
    // DOMParser makes a page that never runs or loads anything.
    const source = new DOMParser().parseFromString(value.slice(0, MAX_HTML), 'text/html');
    const result = source.createElement('div');
    let count = 0;

    function copy(from, to, depth) {
        for (const node of from.childNodes) {
            if (++count > MAX_NODES) return;
            if (node.nodeType === Node.TEXT_NODE) {
                to.append(node.data);
                continue;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            const tag = node.localName;
            if (DROPPED.has(tag) || depth >= MAX_DEPTH) continue;
            if (!TAGS.has(tag)) {
                copy(node, to, depth + 1);
                continue;
            }
            const made = source.createElement(tag);
            for (const [name, allowed] of Object.entries(STYLES)) {
                const style = node.style?.getPropertyValue(name) ?? '';
                if (allowed.test(style)) made.style.setProperty(name, style);
            }
            to.append(made);
            copy(node, made, depth + 1);
        }
    }

    copy(source.body, result, 0);
    return result.innerHTML;
}

// A smaller copy of a picture that can be sent to the others.
export async function packPicture(src, size = PICTURE_SIZE) {
    if (!src) return '';
    try {
        const image = new Image();
        image.src = src;
        await image.decode();
        const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const packed = cleanPicture(canvas.toDataURL('image/jpeg', 0.82));
        return packed || size <= PICTURE_SIZE ? packed : packPicture(src, PICTURE_SIZE);
    } catch {
        return '';
    }
}
