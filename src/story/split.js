// Split party: two groups play in different places at once. Each sees only its own scene until everyone meets again, and then both become part of the chat.
// Only the host runs this. A friend gets what view() returns for them. A running split is kept with the chat, by player name.
import { cleanHTML, cleanText, cleanWords } from '../net/clean.js';
import { list, text, whole } from '../reply.js';
import { rows, same, words } from './record.js';

export const MAX_PLACE = 120;
export const MAX_SAID = 8000;
const MAX_LINES = 40;
const MAX_SCENE = 14000;
const MAX_REPORT = 12000;
const MAX_PLAYERS = 10;
const PHASES = ['writing', 'waiting', 'replying'];

export const has = (names, name) => names.some(other => same(other, name));
const placeOf = value => text(cleanWords(value, MAX_PLACE), MAX_PLACE);
const without = (names, name) => names.filter(other => !same(other, name));

function restore(raw) {
    const groups = list(raw?.groups).slice(0, 2).map(group => ({
        who: words(group?.who, MAX_PLAYERS, 80), place: placeOf(group?.place), posted: group?.posted === true, ready: [], phase: 'writing', problem: '',
        lines: rows(group?.lines, MAX_LINES, line => ({ n: whole(line.n, 1, 999999, 1), who: text(line.who, 80), text: cleanWords(line.text, MAX_SAID) })),
    }));
    return groups.length === 2 ? { made: whole(raw.made, 0, 999999, 0), groups, back: words(raw.back, MAX_PLAYERS, 80), saving: false } : null;
}

// "store" is { read, save }. "ask" gets a group and returns what the AI writes for it. "format" turns text into HTML.
// "onDone" puts the scene of one group into the chat and throws when it cannot. "onBack" runs once everyone is together again.
export function createSplit({ players, store, isOut, isDead, ask, format, onChange, onDone, onBack }) {
    let running = restore(store?.read()?.running);
    let queue = Promise.resolve();
    let closed = false;
    const pages = new Map();

    const nameOf = id => players.find(player => player.id === id)?.name ?? '';
    const groupOf = name => running?.groups.find(({ who }) => has(who, name)) ?? null;
    const here = group => players.filter(player => has(group.who, player.name) && !player.away && !isOut(player.id));
    // As in the shared story, nobody waits for the dead unless there is nobody else.
    function awaited(group) {
        const all = here(group);
        const alive = all.filter(({ id }) => !isDead(id));
        return alive.length ? alive : all;
    }
    // What is already in the chat cannot grow anymore.
    const isFull = group => group.posted || group.lines.length >= MAX_LINES;

    function save() {
        store.save({ running: running && { made: running.made, back: running.back, groups: running.groups.map(({ who, place, lines, posted }) => ({ who, place, lines, posted })) } });
    }

    function add(group, who, said) {
        group.lines.push({ n: ++running.made, who, text: said });
        group.problem = '';
        save();
    }

    // The groups are answered one after the other.
    function answer(group) {
        const mine = running;
        Object.assign(group, { phase: 'waiting', problem: '' });
        queue = queue.then(async () => {
            const isOver = () => closed || running !== mine;
            if (isOver() || mine.saving) {
                group.phase = 'writing';
                return;
            }
            group.phase = 'replying';
            onChange();
            try {
                const said = cleanWords(await ask(group, mine.groups.filter(other => other !== group)), MAX_SAID).trim();
                if (isOver()) return;
                // The scenes are being put into the chat, so this came too late.
                if (mine.saving) {
                    group.phase = 'writing';
                    return;
                }
                if (!said) throw new Error('The reply was empty.');
                add(group, '', said);
            } catch (error) {
                if (isOver()) return;
                group.problem = `The AI could not answer. ${error.message || ''}`.trim();
            }
            Object.assign(group, { phase: 'writing', ready: [] });
            onChange();
            check();
        });
    }

    async function finish() {
        const mine = running;
        if (!mine || mine.saving) return;
        mine.saving = true;
        onChange();
        const played = mine.groups.filter(({ lines }) => lines.length);
        for (const group of played) {
            if (group.posted) continue;
            try {
                await onDone(group);
            } catch (error) {
                const problem = `The scenes were not added to the story, so you are still split up. ${error.message || ''}`.trim();
                mine.groups.forEach(item => { item.problem = problem; });
                Object.assign(mine, { saving: false, back: [] });
                onChange();
                return;
            }
            group.posted = true;
            save();
        }
        running = null;
        save();
        onChange();
        if (!closed) onBack(played);
    }

    // Goes on as soon as nobody is left to wait for.
    function check() {
        if (!running || running.saving || closed) return;
        for (const group of running.groups) {
            const left = awaited(group);
            if (group.phase === 'writing' && !isFull(group) && left.length && left.every(({ name }) => has(group.ready, name))) answer(group);
        }
        const all = running.groups.flatMap(awaited);
        if (all.length && all.every(({ name }) => has(running.back, name)) && running.groups.every(({ phase }) => phase === 'writing')) finish();
    }

    return {
        isRunning: () => Boolean(running),
        canPlay: () => Boolean(store),
        // Resolves when no request for a group is running anymore.
        idle: () => queue,
        begin(groups) {
            if (running || !store) return;
            running = restore({ made: 0, groups });
            if (!running) return;
            pages.clear();
            save();
            running.groups.forEach(answer);
            onChange();
        },
        say(id, value) {
            const name = nameOf(id);
            const group = groupOf(name);
            const said = cleanWords(value, MAX_SAID).trim();
            if (!group || !said || group.phase !== 'writing' || running.saving || isFull(group) || isOut(id)) return false;
            add(group, name, said);
            // The scene changed, so the others get to look again.
            group.ready = [];
            // Nobody else to wait for.
            if (awaited(group).every(player => player.id === id) && !isFull(group)) answer(group);
            onChange();
            return true;
        },
        ready(id) {
            const name = nameOf(id);
            const group = groupOf(name);
            if (!group || group.phase !== 'writing' || running.saving || isOut(id)) return;
            group.ready = has(group.ready, name) ? without(group.ready, name) : [...group.ready, name];
            check();
            onChange();
        },
        // The AI answers this player's group without waiting for the others in it.
        hurry(id) {
            const group = groupOf(nameOf(id));
            if (!group || group.phase !== 'writing' || running.saving || isFull(group)) return;
            answer(group);
            onChange();
        },
        back(id) {
            const name = nameOf(id);
            if (!groupOf(name) || running.saving) return;
            running.back = has(running.back, name) ? without(running.back, name) : [...running.back, name];
            save();
            check();
            onChange();
        },
        end: finish,
        refresh: check,
        close() { closed = true; },
        // What this player may see. Of the other group that is only who and where, and someone who came later watches neither.
        view(id) {
            if (!running) return null;
            const group = groupOf(nameOf(id));
            const page = line => {
                if (!pages.has(line.n)) pages.set(line.n, format(line.text));
                return { n: line.n, who: line.who, html: pages.get(line.n) };
            };
            return {
                who: group?.who ?? [], place: group?.place ?? '', phase: group?.phase ?? 'writing', problem: group?.problem ?? '', ready: group?.ready ?? [],
                canWrite: Boolean(group) && group.phase === 'writing' && !running.saving && !isFull(group), isFull: Boolean(group && isFull(group)),
                back: running.back, saving: running.saving, lines: (group?.lines ?? []).map(page),
                others: running.groups.filter(other => other !== group).map(({ who, place }) => ({ who, place })),
            };
        },
    };
}

// These run at a friend. The lines travel one by one, so a new one does not send the whole scene again.
export const cleanApart = raw => ({ n: whole(raw?.n, 1, 999999, 1), who: text(raw?.who, 80), html: cleanHTML(raw?.html) });
export function cleanSplit(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const names = value => words(value, MAX_PLAYERS, 80);
    return {
        who: names(raw.who), place: text(raw.place, MAX_PLACE), phase: PHASES.includes(raw.phase) ? raw.phase : 'writing', problem: text(raw.problem, 300), ready: names(raw.ready),
        canWrite: raw.canWrite === true, isFull: raw.isFull === true, back: names(raw.back), saving: raw.saving === true,
        lines: list(raw.lines).filter(Number.isInteger).slice(0, MAX_LINES),
        others: rows(raw.others, 2, group => ({ who: names(group.who), place: text(group.place, MAX_PLACE) })),
    };
}
export const readSplitWish = raw => ({
    do: cleanText(raw?.do, 10), text: cleanWords(raw?.text, MAX_SAID),
    groups: list(raw?.groups).slice(0, 2).map(group => ({ ids: list(group?.ids).slice(0, MAX_PLAYERS).map(id => cleanText(id, 40)), place: placeOf(group?.place) })),
});

// Who goes where, by name, or null when that makes no split. Whoever was not placed goes with the second group.
export function planSplit(groups, players) {
    const [first, second] = [0, 1].map(index => ({ ids: list(groups?.[index]?.ids), place: placeOf(groups?.[index]?.place) }));
    const inFirst = players.filter(({ id }) => first.ids.includes(id) && !second.ids.includes(id));
    const inSecond = players.filter(player => !inFirst.includes(player));
    if (!inFirst.length || !inSecond.length || !first.place || !second.place) return null;
    return [{ who: inFirst.map(({ name }) => name), place: first.place }, { who: inSecond.map(({ name }) => name), place: second.place }];
}

export const describeGroup = ({ who, place }) => `${who.join(' and ')}${place ? ` (${place})` : ''}`;
const script = lines => lines.map(line => (line.who ? `**${line.who}:** ${line.text}` : line.text)).join('\n\n');
export const splitMessage = group => `*While the party was split up: ${describeGroup(group)}*\n\n${script(group.lines)}`;

// "notes" are the texts the story AI would get as well. The scene of the other group is left out on purpose.
export function splitPrompt({ group, others, players, card, story, notes, moved = [] }) {
    const scene = script(group.lines).slice(-MAX_SCENE);
    const cast = players.filter(({ name }) => has(group.who, name));
    return `You are the narrator of a group roleplay, and you play everyone except the players.

The world and its main character:
${card}

The story so far:
${story}

${notes.join('\n\n')}

The party has split up. You now write only for this group: ${describeGroup(group)}.
${cast.map(player => `${player.name}: ${player.description || 'no description given'}`).join('\n')}
Somewhere else, at the same time: ${others.map(describeGroup).join('; ')}. They are not in this scene. This group cannot see or hear them and does not know how they are doing, so never tell or hint at it.

${scene ? `The scene of this group since they split up:\n${scene}` : 'Their own scene starts now. Show how they get there and what they find.'}

Write the next part of this scene, in the language and style of the story so far.
- Never write actions, words, thoughts or decisions for ${group.who.join(', ')}.${moved.length ? ` The one exception is the single thing a note above allows for ${moved.join(' and ')}.` : ''}
- Answer what each of them did since your last part. Do not repeat what was already written.
- If it comes to a fight, keep it in the story and let nobody die.
- Do not bring the two groups together. The players decide when they meet again.
- End where the players can act.
Reply with the story text only.`;
}

// What the reply about the reunion and the stats after it are told.
export const reunion = groups => ({ where: groups.map(describeGroup).join('; '), scenes: groups.map(group => `${describeGroup(group)}:\n${script(group.lines).slice(-MAX_REPORT)}`).join('\n\n') });

export const splitNote = ({ reunited }) => (reunited ? `[The party was split up and meets again now: ${reunited.where}.
What each group went through is in the messages that start with "While the party was split up". It happened at the same time and it is true.
Bring them back together in this reply, in a place that makes sense for both. Nobody knows what the other group went through until someone tells it or it can be seen on them, so do not retell it. Let the people here notice wounds, new things and changed moods, let what both groups did have consequences, and leave the players room to compare their stories.]` : '');
