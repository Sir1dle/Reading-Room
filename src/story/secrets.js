// Secrets: hidden things the AI plants in the story, and the ones the party has found.
// A secret must be planted before it can be found, so the AI cannot hand out achievements for nothing.
import { isOn } from '../ideas.js';
import { list, text } from '../reply.js';

const MAX_HIDDEN = 3;
const MAX_FOUND = 60;
const NONE = { hidden: [], found: [] };

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const has = (items, name) => items.some(item => same(item.name, name));

const FORMAT = '"secrets":{"found":[{"name","about"}],"hidden":[{"name","truth","clue"}]}';

const rules = () => `"secrets" are hidden things in this story that the players can discover. "hidden" keeps ${MAX_HIDDEN} of them waiting: when the records hold fewer, add new ones that fit the world and do not contradict the story. "name" is a short title that gives nothing away, "truth" is one sentence with what is really going on, and "clue" is one small sign of it that could be noticed.
"found" is only for a secret from "hidden" in the records whose truth the players uncovered in the latest reply. Use its exact name. "about" is one short sentence on what they found out. A clue or a guess is not enough. Leave it empty otherwise.`;

// Switched off, everything found so far is kept but nothing changes.
function readSecrets(raw, before) {
    const old = before ?? NONE;
    if (!isOn('secrets')) return old;
    const found = list(raw?.found).flatMap(item => {
        const planted = old.hidden.find(secret => same(secret.name, text(item?.name, 60)));
        return planted ? [{ name: planted.name, about: text(item.about, 160) || planted.truth }] : [];
    }).filter((item, index, all) => all.findIndex(other => same(other.name, item.name)) === index);
    const known = [...old.found, ...found].slice(-MAX_FOUND);
    const hidden = old.hidden.filter(item => !has(found, item.name));
    for (const item of list(raw?.hidden)) {
        const secret = { name: text(item?.name, 60), truth: text(item?.truth, 200), clue: text(item?.clue, 160) };
        if (hidden.length >= MAX_HIDDEN) break;
        if (secret.name && secret.truth && !has(hidden, secret.name) && !has(known, secret.name)) hidden.push(secret);
    }
    return { hidden, found: known };
}

export const secretsExtra = {
    id: 'secrets', key: 'secrets', format: FORMAT, rules, read: readSecrets,
    record: ({ hidden, found }) => ({ hidden, found: found.map(item => item.name) }),
};

// The secrets in "now" that were not found yet in "before".
export const newSecrets = (now, before) => (now?.found ?? []).filter(item => !has(before?.found ?? [], item.name));

export function secretsNote({ tracker }) {
    const { hidden } = tracker?.secrets ?? NONE;
    return hidden.length ? `[Hidden truths of this story. The players do not know them:
${hidden.map(({ name, truth, clue }) => `${name}: ${truth}${clue ? ` A sign of it: ${clue}` : ''}`).join('\n')}
Keep them true. Let a small sign show when it fits, and never explain it or point at it. Reveal one only when the players work it out or look in the right place.]` : '';
}
