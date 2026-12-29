// The quote wall: lines from the story that players pinned. It is kept with the chat, and nothing of it goes to the AI.
// Only the host changes the wall. A friend sends which words they picked, and the host checks that they are really in the message.
import { isOn } from '../ideas.js';
import { cleanText } from '../net/clean.js';
import { list, text, whole } from '../reply.js';
import { rows, same } from './record.js';

export const MAX_QUOTES = 60;
export const MAX_QUOTE = 400;
export const MAX_SPEAKER = 60;
const MAX_PARTS = 6;
const BLOCKS = 'br, p, div, li, blockquote, h1, h2, h3, h4, h5, h6, tr, pre, summary';

// What a message shows, sentence by sentence.
export function shownLines(html) {
    const box = document.createElement('template');
    box.innerHTML = html;
    box.content.querySelectorAll('style, script, button').forEach(node => node.remove());
    for (const node of box.content.querySelectorAll(BLOCKS)) {
        node.before('\n');
        node.after('\n');
    }
    return box.content.textContent.split('\n')
        .flatMap(line => line.replace(/\s+/g, ' ').trim().match(/.+?(?:(?<!\b(?:Mr|Mrs|Ms|Dr|St))[.!?\u2026]+["'\u201d\u2019\u00bb)*]*(?=\s|$)|$)/g) ?? [])
        .flatMap(line => line.trim().match(/.{1,300}(?=\s|$)|\S{300}/g) ?? [])
        .map(line => line.trim()).filter(line => /[\p{L}\p{N}]/u.test(line));
}

export const joinParts = parts => parts.join(' ... ');
const bare = value => value.replace(/\s+/g, '');

// "store" is { read, save }.
export function createQuotes({ players, store, messages, onChange }) {
    const all = () => list(store?.read()?.list);

    function pin(player, wish) {
        const message = messages().find(({ id }) => id === wish.id);
        const parts = wish.parts.filter(Boolean);
        const quote = joinParts(parts);
        if (!message || !parts.length || quote.length > MAX_QUOTE || all().length >= MAX_QUOTES) return;
        const shown = bare(shownLines(message.html()).join(''));
        if (parts.some(part => !shown.includes(bare(part))) || all().some(item => same(item.text, quote))) return;
        const made = whole(store.read()?.made, 0, 999999, 0) + 1;
        // The AI speaks for many characters, so whoever pins the line says who it was.
        const who = (message.player ? '' : wish.who) || message.name;
        store.save({ made, list: [...all(), { n: made, who, text: quote, by: player.name }] });
        onChange();
    }

    return {
        // "wish" is { do: 'pin', id, parts, who } or { do: 'remove', n }.
        wish(id, wish) {
            const player = players.find(item => item.id === id);
            if (!player || !store || !isOn('quotes')) return;
            if (wish.do === 'pin') pin(player, wish);
            const quote = wish.do === 'remove' && all().find(({ n }) => n === wish.n);
            if (!quote || !(player.host || same(quote.by, player.name))) return;
            store.save({ ...store.read(), list: all().filter(item => item !== quote) });
            onChange();
        },
        page: () => (isOn('quotes') && store ? [{ id: 'quotes', value: all() }] : []),
    };
}

export const readQuoteWish = raw => ({
    do: raw?.do === 'remove' ? 'remove' : 'pin', id: raw?.id, n: raw?.n, who: cleanText(raw?.who, MAX_SPEAKER),
    parts: list(raw?.parts).slice(0, MAX_PARTS).map(part => cleanText(part, MAX_QUOTE)),
});

export const cleanQuotes = raw => rows(raw, MAX_QUOTES, item => ({ n: whole(item.n, 0, 999999, 0), who: text(item.who, 80), text: text(item.text, MAX_QUOTE), by: text(item.by, 80) }));
