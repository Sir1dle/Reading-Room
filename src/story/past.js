// Flashbacks: two players act out a scene from their shared past while the others watch. Once both agree on it, it is canon.
// Only the host runs this. Friends get what view() returns. What became canon is kept with the chat.
import { isOn } from '../ideas.js';
import { cleanText, cleanWords } from '../net/clean.js';
import { list, text, whole } from '../reply.js';
import { rows, words } from './record.js';

export const MAX_TOPIC = 120;
export const MAX_SAID = 1000;
const MAX_LINES = 40;
const MAX_KEPT = 30;
const MAX_TOLD = 8;
const TOLD_LENGTH = 700;

// "store" is { read, save }. "onDone" gets the finished memory and returns when it is in the chat.
export function createPast({ players, store, onChange, onDone }) {
    let scene = null;
    const all = () => list(store?.read()?.list);
    const nameOf = id => players.find(player => player.id === id)?.name ?? '';

    function clear() {
        if (!scene) return;
        scene = null;
        onChange();
    }

    async function finish() {
        const mine = scene;
        mine.saving = true;
        onChange();
        const made = whole(store.read()?.made, 0, 999999, 0) + 1;
        const memory = { n: made, title: mine.title, who: mine.who.map(nameOf), lines: mine.lines.map(({ who, text: said }) => ({ who: nameOf(who), text: said })) };
        const done = await onDone(memory, mine.who[0]);
        if (done) store.save({ made, list: [...all(), memory].slice(-MAX_KEPT) });
        if (scene !== mine) return;
        mine.saving = false;
        mine.agreed = [];
        if (done) clear();
        else onChange();
    }

    return {
        clear, all,
        canPlay: () => Boolean(store),
        view: () => scene && { title: scene.title, who: scene.who, lines: scene.lines, agreed: scene.agreed, saving: scene.saving },
        begin(title, who) {
            if (scene || !store) return;
            scene = { title, who, lines: [], agreed: [], saving: false };
            onChange();
        },
        // Without one of the two there is no scene.
        refresh() { if (scene && !scene.saving && scene.who.some(id => !nameOf(id))) clear(); },
        // "wish" is { do, text, n }.
        wish(id, wish) {
            const player = players.find(item => item.id === id);
            if (!player) return;
            if (wish.do === 'forget') {
                const memory = all().find(({ n }) => n === wish.n);
                if (!memory || !(player.host || memory.who.includes(player.name))) return;
                store.save({ ...store.read(), list: all().filter(item => item !== memory) });
                onChange();
                return;
            }
            if (!scene || scene.saving) return;
            const plays = scene.who.includes(id);
            if (wish.do === 'stop' && (plays || player.host)) {
                clear();
                return;
            }
            if (!plays) return;
            if (wish.do === 'say') {
                const said = cleanWords(wish.text, MAX_SAID).trim();
                if (!said || scene.lines.length >= MAX_LINES) return;
                scene.lines.push({ who: id, text: said });
                // The scene changed, so both look at it again.
                scene.agreed = [];
                onChange();
            }
            if (wish.do === 'agree' && scene.lines.length && !scene.agreed.includes(id)) {
                scene.agreed.push(id);
                if (scene.who.every(who => scene.agreed.includes(who))) finish();
                else onChange();
            }
        },
        // The World page, which everyone sees.
        page: () => (isOn('flashbacks') ? [{ id: 'past', value: all() }] : []),
    };
}

// These run at a friend.
export const cleanPast = raw => rows(raw, MAX_KEPT, item => ({
    n: whole(item.n, 1, 999999, 1), title: text(item.title, MAX_TOPIC), who: words(item.who, 2, 80),
    lines: rows(item.lines, MAX_LINES, line => ({ who: text(line.who, 80), text: cleanWords(line.text, MAX_SAID) })),
}));
export function cleanScene(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const ids = value => list(value).slice(0, 2).map(id => cleanText(id, 40));
    return { title: text(raw.title, MAX_TOPIC), who: ids(raw.who), agreed: ids(raw.agreed), saving: raw.saving === true, lines: rows(raw.lines, MAX_LINES, line => ({ who: cleanText(line.who, 40), text: cleanWords(line.text, MAX_SAID) })) };
}
export const readPastWish = raw => ({ do: cleanText(raw?.do, 10), to: cleanText(raw?.to, 40), n: whole(raw?.n, 0, 999999, 0), text: cleanWords(raw?.text, MAX_SAID) });

const script = lines => lines.map(({ who, text: said }) => `**${who}:** ${said}`);
export const pastMessage = ({ title, lines }) => `*Flashback: ${title}*\n\n${script(lines).join('\n\n')}`;

// "recalled" has the titles of the flashbacks the AI has not answered yet.
export function pastNote({ past = [], recalled = [] }) {
    if (!past.length) return '';
    const told = past.slice(-MAX_TOLD).map(({ title, who, lines }) => {
        const whole = lines.map(line => `${line.who}: ${line.text}`).join(' / ').replace(/\s+/g, ' ');
        return `${title} (${who.join(' and ')}): ${whole.length > TOLD_LENGTH ? `${whole.slice(0, TOLD_LENGTH)}...` : whole}`;
    });
    return `[The players acted out these scenes from their shared past. They really happened, long before the present, and nothing may contradict them:
${told.join('\n')}
Let the two carry it with them, and bring it back when it fits.${recalled.length ? ` Played just now: ${recalled.join(', ')}. That is a memory, so do not answer it as if it happened here. Go on in the present, right where things were.` : ''}]`;
}
