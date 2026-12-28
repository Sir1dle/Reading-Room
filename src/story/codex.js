// The Codex: everyone the party came across, and what they found out about them.
// Each reply only keeps what it added, as "pages" inside its own stats. The book is put together from all of them, so it follows swipes and deleted messages.
import { isOn } from '../ideas.js';
import { list, text, whole } from '../reply.js';

const MAX_FACTS = 16;
const MAX_RUMOURS = 8;
const MAX_NEW = 3;
const BASICS = ['title', 'race', 'age', 'affiliation', 'look'];
const TRUSTED_FROM = 50;
const BROKEN_AT = 10;

export const TOPICS = [['past', 'Past'], ['likes', 'Likes'], ['fears', 'Fears'], ['goal', 'Goal'], ['ties', 'Ties'], ['power', 'Power'], ['weakness', 'Weak point']];
export const SOURCES = { told: 'They told you', seen: 'You saw it', found: 'You found out' };
// "won" and "defeated" after a fight come from the fight itself, never from the AI.
export const ENDINGS = { defeated: 'Defeated', spared: 'Spared', escaped: 'Escaped', parted: 'Parted ways', died: 'Died', won: 'Beat you', slain: 'Slain', fled: 'You got away' };
const TOLD_ENDINGS = ['defeated', 'spared', 'escaped', 'parted', 'died'];

// From the warmest feeling down. "open" tells the story AI how much they share.
const STAGES = [
    { from: 75, id: 'bonded', name: 'Bonded', open: 'hides very little from them' },
    { from: 50, id: 'trusted', name: 'Trusted', open: 'opens up about their past and fears when the moment is right' },
    { from: 25, id: 'familiar', name: 'Familiar', open: 'shares opinions and some of their past, but not what hurts' },
    { from: 8, id: 'acquaintance', name: 'Acquaintance', open: 'talks about everyday things only' },
    { from: -29, id: 'stranger', name: 'Stranger', open: 'gives away nothing personal' },
    { from: -59, id: 'rival', name: 'Rival', open: 'gives away nothing and may mislead them' },
    { from: -100, id: 'nemesis', name: 'Nemesis', open: 'lies to them and uses what they learn against them' },
];

export const stageOf = value => STAGES.find(({ from }) => value >= from) ?? STAGES.at(-1);
export const idOf = name => name.trim().toLowerCase();
const same = (a, b) => idOf(a) === idOf(b);
const isKey = (keys, value) => Object.hasOwn(keys, value);
// They trusted this player once, and do not anymore.
export const isBroken = ({ peak = 0, value }) => peak >= TRUSTED_FROM && value <= BROKEN_AT;

const blank = name => ({ name, met: 0, first: null, last: null, basics: {}, picture: null, bonds: [], views: {}, facts: [], rumours: [], secret: '', found: false, end: null, thought: '' });

function turnPage(entry, page) {
    const bonds = [...entry.bonds];
    for (const bond of list(page.bonds)) {
        const at = bonds.findIndex(item => same(item.to, bond.to));
        const peak = Math.max(bonds[at]?.peak ?? 0, bond.value);
        bonds.splice(at < 0 ? bonds.length : at, 1, { ...bond, peak });
    }
    const settled = list(page.settled);
    return {
        ...entry, bonds,
        met: entry.met + (page.arrived ? 1 : 0),
        first: entry.first ?? page.at ?? null,
        last: page.at ?? entry.last,
        basics: { ...entry.basics, ...page.basics },
        picture: page.picture ?? entry.picture,
        views: { ...entry.views, ...page.views },
        facts: [...entry.facts, ...list(page.facts)],
        rumours: [...entry.rumours, ...list(page.rumours).map(about => ({ about, is: 'open' }))]
            .map((rumour, index) => ({ ...rumour, is: settled.find(({ n }) => n === index + 1)?.is ?? rumour.is })),
        secret: entry.secret || page.secret || '',
        found: entry.found || page.found === true,
        end: page.arrived && !page.end ? null : page.end ?? entry.end,
        thought: page.thought ?? entry.thought,
    };
}

export function readBook(trackers) {
    const book = new Map();
    for (const tracker of trackers) {
        for (const page of list(tracker?.codex)) book.set(idOf(page.name), turnPage(book.get(idOf(page.name)) ?? blank(page.name), page));
    }
    return [...book.values()];
}

export const findEntry = (book, name) => book?.find(entry => same(entry.name, name)) ?? null;

const FORMAT = '"codex":[{"name","facts":[{"topic","about","by"}],"rumours":[],"settled":[{"n","is"}],"views":[{"to","about"}],"secret","secretFound","end"}]';
const rules = () => `"codex" is what the players' characters know about the other characters. Give an entry only for a character about whom something below is new. Never use knowledge from outside this story that the players have not learned in it.
"facts" are things the players really learned in the latest reply, each in one short sentence. "topic" is one of: ${TOPICS.map(([id]) => id).join(', ')}. "by" is "told" if the character said it themselves, "seen" if the players saw it, or "found" if they learned it from a letter, by spying or from someone reliable. Do not repeat what is already known in the records. "weakness" is only for something that could be used in a fight.
"rumours" are short sentences the players heard about someone from others, and that may be false. "settled" is for a rumour from the records that turned out "true" or "false", with its number as "n".
"views" say what the character thinks of a player, in one sentence in their own voice. Give one at the first meeting and again when their feelings really changed.
"secret" is the one deepest thing an important character hides, in one sentence. Give it once, for someone who matters and has none in the records. "secretFound" is true only if the players uncovered exactly that secret in the latest reply.
"end" is one of ${TOLD_ENDINGS.join(', ')}, and only when the latest reply settled how things ended with them for now.`;

// Only the raw answer. writePages turns it into pages, because that needs the people and the book.
export const codexExtra = { id: 'codex', key: 'codex', format: FORMAT, rules, read: raw => (isOn('codex') ? list(raw) : undefined) };

// What the AI sees of the book: only those who are in its records anyway.
export const recordBook = (book, before) => ({
    codex: (before?.people ?? []).filter(person => !person.player).map(({ name }) => findEntry(book, name)).filter(Boolean).map(entry => ({
        name: entry.name,
        known: entry.facts.map(({ topic, about }) => `${topic}: ${about}`),
        rumours: entry.rumours.map(({ about, is }, index) => ({ n: index + 1, about, is })),
        views: entry.views,
        secret: entry.secret, secretFound: entry.found,
    })),
});

function newFacts(raw, known) {
    const facts = [];
    for (const item of list(raw)) {
        const fact = { topic: item?.topic, about: text(item?.about, 160), by: isKey(SOURCES, item?.by) ? item.by : 'found' };
        const isNew = fact.about && ![...known, ...facts].some(({ about }) => same(about, fact.about));
        if (isNew && TOPICS.some(([id]) => id === fact.topic)) facts.push(fact);
    }
    return facts.slice(0, Math.min(MAX_NEW, Math.max(0, MAX_FACTS - known.length)));
}

function newRumours(raw, known) {
    const all = list(raw).map(item => text(item?.about ?? item, 160)).filter(Boolean);
    return all.filter((about, index) => all.indexOf(about) === index && !known.some(rumour => same(rumour.about, about)))
        .slice(0, Math.min(MAX_NEW, Math.max(0, MAX_RUMOURS - known.length)));
}

// How a fight ended for each enemy, from the fight itself.
export function endingsOf({ outcome, enemies, beaten, spared = [], killed = [] }) {
    const left = { defeat: 'won', escaped: 'fled' }[outcome];
    const all = [
        ...beaten.map(unit => ({ name: unit.name, how: spared.includes(unit.name) ? 'spared' : killed.includes(unit.name) ? 'slain' : 'defeated', picture: unit.picture ?? null })),
        ...(left ? enemies.filter(unit => unit.hp > 0 && !unit.spared).map(unit => ({ name: unit.name, how: left, picture: unit.picture ?? null })) : []),
    ];
    return all.filter((item, index) => all.findIndex(other => same(other.name, item.name)) === index);
}

function writePage({ entry, person, raw, before, players, at, ending }) {
    const end = ending?.how;
    const page = { name: entry.name };
    const add = (key, value) => { if (Array.isArray(value) ? value.length : value && Object.keys(value).length) page[key] = value; };
    if (person?.here || end) page.at = at;
    if ((person?.here && !before?.here) || !entry.met) page.arrived = true;
    if (person) {
        add('basics', Object.fromEntries(BASICS.filter(key => person[key] && person[key] !== 'Unknown' && person[key] !== entry.basics[key]).map(key => [key, person[key]])));
        add('bonds', person.bonds.filter(bond => {
            const old = entry.bonds.find(item => same(item.to, bond.to));
            return old?.value !== bond.value || old.label !== bond.label;
        }).map(({ to, value, label }) => ({ to, value, label })));
        if (person.thought && person.thought !== entry.thought) page.thought = person.thought;
    }
    const picture = person?.picture ?? (entry.picture ? null : ending?.picture);
    if (picture && JSON.stringify(picture) !== JSON.stringify(entry.picture)) page.picture = picture;
    add('facts', newFacts(raw?.facts, entry.facts));
    add('rumours', newRumours(raw?.rumours, entry.rumours));
    add('settled', list(raw?.settled).map(item => ({ n: whole(item?.n, 1, MAX_RUMOURS, 0), is: item?.is === true ? 'true' : item?.is === false ? 'false' : item?.is }))
        .filter(({ n, is }) => entry.rumours[n - 1]?.is === 'open' && ['true', 'false'].includes(is)));
    add('views', Object.fromEntries(list(raw?.views).map(item => [players.find(player => same(player.name, text(item?.to, 60)))?.name, text(item?.about, 200)])
        .filter(([to, about]) => to && about && entry.views[to] !== about)));
    const secret = text(raw?.secret, 200);
    if (secret && !entry.secret) page.secret = secret;
    // It has to be there before it can be found, so a secret is never planted and found at once.
    if (entry.secret && !entry.found && raw?.secretFound === true) page.found = true;
    const how = end ?? (TOLD_ENDINGS.includes(raw?.end) ? raw.end : '');
    if (how && (end || entry.end?.how !== how)) page.end = { how, place: at.place, when: at.when, about: person?.history?.[0]?.what ?? '' };
    return page;
}

// Replaces what the AI sent with the pages for this reply. "endings" comes from endingsOf, when there was a fight.
export function writePages(tracker, { before = null, book = [], players, endings = [] }) {
    if (!isOn('codex')) return tracker;
    const { place, date, time } = tracker.scene;
    const at = { place, when: [date, time].filter(Boolean).join(', ') };
    const given = list(tracker.codex);
    const isPlayer = name => players.some(player => same(player.name, name));
    const names = [...tracker.people.filter(person => !person.player && (person.here || findEntry(book, person.name))).map(({ name }) => name), ...endings.map(({ name }) => name), ...book.map(({ name }) => name)];
    const pages = names.filter((name, index) => !isPlayer(name) && names.findIndex(other => same(other, name)) === index).map(name => writePage({
        entry: findEntry(book, name) ?? blank(name), at, players,
        person: tracker.people.find(person => same(person.name, name)),
        raw: given.find(item => same(text(item?.name, 60), name)),
        before: before?.people.find(person => same(person.name, name)),
        ending: endings.find(ending => same(ending.name, name)),
    })).filter(page => Object.keys(page).length > 1);
    return { ...tracker, codex: pages };
}

// The deepest secrets that were uncovered with these pages, as achievements.
export const foundSecrets = (tracker, book) => list(tracker?.codex).filter(page => page.found)
    .map(({ name }) => ({ name: `The truth about ${name}`, about: findEntry(book, name)?.secret ?? '' })).filter(({ about }) => about);

// What players may see, the host included. A secret that was not found only shows that there is one.
export const shownBook = book => book.map(({ secret, found, thought, picture, ...entry }) => ({
    ...entry, hasSecret: Boolean(secret), secret: found ? secret : '',
    thought: entry.bonds.some(({ value }) => stageOf(value).id === 'bonded') ? thought : '',
}));

export const MAX_ENTRIES = 80;

// One entry of the shown book as a friend gets it from the host.
export function cleanEntry(raw) {
    const name = text(raw?.name, 80);
    if (!name) return null;
    const spot = value => (value && typeof value === 'object' ? { place: text(value.place, 80), when: text(value.when, 170) } : null);
    return {
        name, met: whole(raw.met, 0, 9999, 0), first: spot(raw.first), last: spot(raw.last),
        basics: Object.fromEntries(BASICS.map(key => [key, text(raw.basics?.[key], 160)]).filter(([, value]) => value)),
        bonds: list(raw.bonds).slice(0, 8).map(bond => ({ to: text(bond?.to, 80), value: whole(bond?.value, -100, 100, 0), peak: whole(bond?.peak, 0, 100, 0), label: text(bond?.label, 30) })),
        views: Object.fromEntries(Object.entries(raw.views ?? {}).slice(0, 10).map(([to, about]) => [text(to, 80), text(about, 200)]).filter(([to, about]) => to && about)),
        facts: list(raw.facts).slice(0, MAX_FACTS).map(fact => ({ topic: text(fact?.topic, 20), about: text(fact?.about, 160), by: isKey(SOURCES, fact?.by) ? fact.by : 'found' })).filter(fact => fact.about),
        rumours: list(raw.rumours).slice(0, MAX_RUMOURS).map(rumour => ({ about: text(rumour?.about, 160), is: ['true', 'false'].includes(rumour?.is) ? rumour.is : 'open' })).filter(rumour => rumour.about),
        hasSecret: raw.hasSecret === true, secret: text(raw.secret, 200), thought: text(raw.thought, 300),
        end: isKey(ENDINGS, raw.end?.how) ? { how: raw.end.how, ...spot(raw.end), about: text(raw.end.about, 160) } : null,
    };
}

// For the story AI: how open each character is towards each player, and what they hide.
export function codexNote({ tracker, book = [] }) {
    const lines = (tracker?.people ?? []).filter(person => person.here && !person.player).flatMap(({ name }) => {
        const entry = findEntry(book, name);
        if (!entry) return [];
        const open = entry.bonds.map(bond => `towards ${bond.to}: ${isBroken(bond) ? 'trusted them once, feels betrayed and no longer opens up' : stageOf(bond.value).open}`);
        const known = entry.facts.map(({ about }) => about);
        return [[`${name}:`, open.length ? `${open.join('; ')}.` : 'gives away nothing personal.', known.length ? `The players already know: ${known.join(' ')}` : '',
            entry.secret && !entry.found ? `Hides from everyone: ${entry.secret}` : ''].filter(Boolean).join(' ')];
    });
    return lines.length ? `[How much the characters show of themselves:
${lines.join('\n')}
Let people learn about them bit by bit, through talk, actions and what others say. Rumours may be wrong. Never explain a hidden thing outright; it comes out only when a player earns it or works it out.]` : '';
}

// For the fight AI: what the players know, so moves and weak points fit it.
export const describeKnown = (book = []) => book.filter(({ facts }) => facts.length)
    .map(({ name, facts }) => `What the players know about ${name}: ${facts.map(({ topic, about }) => `(${topic}) ${about}`).join(' ')}`).join('\n');

const WEAK_BONUS = 1.2;
const HEART_BONUS = 1.3;
const HEART = ['likes', 'fears', 'goal', 'ties'];

// Knowing someone pays off in a fight. Each bonus is announced once per enemy.
export function codexMod(book = []) {
    const told = new Set();
    const knows = (unit, topics) => findEntry(book, unit.name)?.facts.findLast(({ topic }) => topics.includes(topic));
    const bonus = (value, { actor, target, say }, topics, factor, label) => {
        const fact = actor.side === 'party' && target.side === 'enemy' ? knows(target, topics) : null;
        if (!fact) return value;
        if (!told.has(label + target.id)) say(target, `${label}: ${fact.about}`, 'good');
        told.add(label + target.id);
        return value * factor;
    };
    return {
        id: 'codex', order: 20,
        damage: (value, facts) => bonus(value, facts, ['weakness'], WEAK_BONUS, 'You know the weak point'),
        talk: (value, facts) => bonus(value, facts, HEART, HEART_BONUS, 'Your words hit home'),
    };
}
