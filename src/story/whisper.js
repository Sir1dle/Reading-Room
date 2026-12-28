// Private whispers: two players scheme and nobody else sees it, the host's screen included. They are kept with the chat, by player name.
// The AI knows them, because a plan it never hears of could not work. Its note stays closed for the host.
import { isOn } from '../ideas.js';
import { cleanWords } from '../net/clean.js';
import { list, text, whole } from '../reply.js';
import { rows, same } from './record.js';

export const MAX_WHISPER = 600;
const MAX_KEPT = 300;
const MAX_SHOWN = 60;
const MAX_TOLD = 24;

// "store" is { read, save }.
export function createWhispers(store) {
    const all = () => list(store?.read()?.list);
    return {
        // Returns whether it was said.
        say(from, to, value) {
            const words = cleanWords(value, MAX_WHISPER).trim();
            if (!isOn('whispers') || !store || !from || !to || same(from, to) || !words) return false;
            const made = whole(store.read()?.made, 0, 999999, 0) + 1;
            store.save({ made, list: [...all(), { n: made, from, to, text: words }].slice(-MAX_KEPT) });
            return true;
        },
        // What this player may read, or null while the idea is off.
        own(name) {
            if (!isOn('whispers') || !name) return null;
            return all().filter(({ from, to }) => same(from, name) || same(to, name)).slice(-MAX_SHOWN)
                .map(item => ({ n: item.n, with: same(item.from, name) ? item.to : item.from, mine: same(item.from, name), text: item.text }));
        },
        // Only for the AI.
        told: () => (isOn('whispers') ? all().slice(-MAX_TOLD) : []),
    };
}

// Runs at a friend.
export const cleanWhispers = raw => (Array.isArray(raw)
    ? rows(raw, MAX_SHOWN, item => ({ n: whole(item.n, 1, 999999, 1), with: text(item.with, 80), mine: item.mine === true, text: cleanWords(item.text, MAX_WHISPER) })).filter(item => item.with && item.text)
    : null);

export const whisperNote = ({ whispers = [] }) => (whispers.length ? `[Some players whisper to each other in secret. Only the two in each line know about it, and the other players must not learn of it from you:
${whispers.map(({ from, to, text: words }) => `${from} to ${to}: ${words}`).join('\n')}
Everyone reads your reply. So never quote, mention or hint at a whisper, and let no character know what was said. Use it only to understand what these two are up to: when they act on it, let it work or fail like any other plan, and let others notice only what they could really see.]` : '');
