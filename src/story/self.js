// What the story does to the players themselves: awakenings, scars, forbidden power, oaths, keepsakes, breaking points and trust.
// The AI only reports what happened. Every number is kept here, so it cannot jump around or be forgotten.
import { isOn } from '../ideas.js';
import { list, text, whole } from '../reply.js';
import { getRoll, isRaisable, raiseRoll, TIERS } from '../tiers.js';
import { FAREWELL_DEEDS, isFarewell, planFarewell } from './farewell.js';
import { extra, nextNumber, playerIn, rows, same, whoIn } from './record.js';
import { addPractice, cleanSignature, evolveMove, shownSignature, signatureExtra, signatureNews, signatureNote } from './signature.js';

const signed = value => `${value > 0 ? '+' : ''}${value}%`;

// Awakenings
const MAX_AWAKE = 20;
const AWAKE_REST = 15;
// Three steps are one letter, such as D to C.
const AWAKE_STEPS = [3, 6];

const stepsOf = (tracker, name) => (isOn('awakenings') ? (tracker?.awake ?? []).filter(({ who }) => same(who, name)).reduce((sum, { steps }) => sum + steps, 0) : 0);
// What someone was born with, plus what woke up in them during this story.
export const rollOf = (name, tracker) => raiseRoll(getRoll(name), stepsOf(tracker, name));

const awakenings = extra({
    id: 'awakenings', key: 'awake', start: [],
    format: '"awake":{"who","what","size"}',
    rules: () => '"awake" is for a moment in the latest reply that changed what a player is capable of for good: a power breaking loose, a limit torn down at the worst moment, a truth about themselves accepted at last. It is very rare, and most stories have two or three in all. Winning a fight, training or feeling determined is none. "what" is one short sentence about the moment, and "size" is 1, or 2 when nobody who saw it will ever look at them the same way.',
    read(raw, before, { players }) {
        const aged = before.map(item => ({ ...item, age: item.age + 1 }));
        const { who: name, what: moment, size } = raw ?? {};
        const who = playerIn(players, name);
        const what = text(moment, 160);
        const steps = AWAKE_STEPS[whole(size, 1, AWAKE_STEPS.length, 1) - 1];
        const roll = who && raiseRoll(getRoll(who), aged.filter(item => item.who === who).reduce((sum, item) => sum + item.steps, 0));
        if (!what || !isRaisable(roll) || aged.some(item => item.who === who && item.age < AWAKE_REST)) return aged;
        return [...aged, { who, what, steps, from: roll.tier, to: raiseRoll(roll, steps).tier, age: 0 }].slice(-MAX_AWAKE);
    },
    record: items => items.map(({ who, what }) => ({ who, what })),
});

const awakeNote = ({ tracker }) => {
    const fresh = (tracker?.awake ?? []).filter(({ age }) => age < 3);
    return fresh.length ? `[${fresh.map(({ who, what }) => `Something woke up in ${who}: ${what}`).join(' ')} It is theirs for good. Let others notice that they are stronger than before, and let it still feel new and hard to control.]` : '';
};

// Scars. The game picks what each one does, so a scar is never only a story.
const MAX_SCARS = 6;
const SCARS = {
    'Scar across the face': { downBy: { heals: 0.92 }, upBy: { taken: 0.95 }, downText: '-8% healing given', upText: 'Enemies hesitate: 5% less damage taken' },
    'Scarred hands': { downBy: { hits: 0.96 }, upBy: { heavy: 1.12 }, downText: '-4% damage', upText: '+12% damage with heavy attacks' },
    'Scar over the ribs': { downBy: { health: 0.95 }, upBy: { hurt: 1.1 }, downText: '-5% full health', upText: '+10% damage below half health' },
    'Badly healed shoulder': { downBy: { hits: 0.96 }, upBy: { healed: 1.12 }, downText: '-4% damage', upText: '+12% healing received' },
    'Scar down the back': { downBy: { taken: 1.05 }, upBy: { hits: 1.06 }, downText: '5% more damage taken', upText: '+6% damage' },
    'Burned forearm': { downBy: { healed: 0.92 }, upBy: { taken: 0.95 }, downText: '-8% healing received', upText: 'Used to pain: 5% less damage taken' },
    'A leg that aches in the cold': { downBy: { taken: 1.05 }, upBy: { heals: 1.12 }, downText: '5% more damage taken', upText: 'Knows what hurts: +12% healing given' },
    'Scar across the throat': { downBy: { heals: 0.92 }, upBy: { hurt: 1.1 }, downText: '-8% healing given', upText: '+10% damage below half health' },
};
const SCAR_NAMES = Object.keys(SCARS);
const scarsOf = (tracker, name) => (isOn('scars') ? (tracker?.scars ?? []).filter(({ who }) => same(who, name)) : []);
// Everything one player's scars change, multiplied together.
export function scarForce(tracker, name) {
    const force = { hits: 1, heavy: 1, hurt: 1, taken: 1, heals: 1, healed: 1, health: 1 };
    for (const { mark } of scarsOf(tracker, name)) for (const part of [SCARS[mark]?.downBy, SCARS[mark]?.upBy]) for (const [key, value] of Object.entries(part ?? {})) force[key] *= value;
    return force;
}

function addScar(scars, { who, mark, why }) {
    const own = scars.filter(scar => scar.who === who);
    if (own.length >= MAX_SCARS || own.some(scar => scar.mark === mark) || !SCARS[mark]) return scars;
    return [...scars, { who, mark, why }];
}
function pickScar(scars, who, random) {
    const free = SCAR_NAMES.filter(mark => !scars.some(scar => scar.who === who && scar.mark === mark));
    return free[Math.floor(random() * free.length)] ?? '';
}

const scars = extra({
    id: 'scars', key: 'scars', start: [],
    format: '"scars":[{"who","mark","why"}]',
    rules: () => `"scars" are for a player who was truly beaten or badly hurt in the latest reply, in a way that marks them for life. Leave it out for scratches, for wins and for a fight that was played out separately. "mark" is the closest of: ${SCAR_NAMES.join(', ')}. "why" is one short sentence on how they got it.`,
    read(raw, before, { players, fought }) {
        let now = before;
        for (const item of fought ? [] : list(raw).slice(0, 2)) {
            const who = playerIn(players, item?.who);
            const mark = SCAR_NAMES.find(name => same(name, text(item?.mark, 60)));
            if (who && mark) now = addScar(now, { who, mark, why: text(item.why, 160) });
        }
        return now;
    },
    record: items => items.map(({ who, mark }) => ({ who, mark })),
});

const scarsNote = ({ tracker }) => {
    const lines = (tracker?.scars ?? []).map(({ who, mark, why }) => `${who}: ${mark.toLowerCase()}.${why ? ` ${why}` : ''}`);
    return lines.length ? `[Scars the players carry for life:
${lines.join('\n')}
They never fade. Now and then someone looks at one, asks about it, or it aches at the wrong time.]` : '';
};

// Corruption
export const CORRUPT_STAGES = [[75, 'It acts for them'], [50, 'It moves their hands'], [25, 'It pulls at them'], [0, 'It whispers']];
const ACTS_AT = 50;
const OFFER_REST = 8;
const OFFER_STAYS = 3;
const ACCEPTED_AT = 10;
export const corruptStage = level => CORRUPT_STAGES.find(([from]) => level >= from)[1];
export const corruptionOf = (tracker, name) => (isOn('corruption') ? tracker?.corruption?.people.find(({ who }) => same(who, name)) ?? null : null);
export const offerIn = tracker => (isOn('corruption') ? tracker?.corruption?.offer ?? null : null);

const corruption = extra({
    id: 'corruption', key: 'corruption', start: { offer: null, rest: 0, people: [] },
    format: '"corruption":{"offer":{"who","name","from","price"},"used":[],"resisted":[],"freed":[]}',
    rules: () => '"corruption" is about forbidden power. "offer" is only for a player who was clearly offered such power in the latest reply, by someone or something that wants them for it: "name" is what the power is called, "from" is who or what offers it, and "price" is what it hints it will cost, in one short sentence. Whether they take it is up to the player, so never count it as taken. For players the records show with such power: "used" names those who drew on it in the latest reply, "resisted" those who fought its will and paid for it, and "freed" those who were truly cut loose from it, which takes a great deed and never just a wish.',
    read(raw, before, { players }) {
        const freed = list(raw?.freed).flatMap(name => whoIn(players, name));
        const used = list(raw?.used).flatMap(name => whoIn(players, name));
        const resisted = list(raw?.resisted).flatMap(name => whoIn(players, name));
        const people = before.people.filter(({ who }) => !freed.includes(who)).map(person => ({
            ...person, level: whole(person.level + 1 + (used.includes(person.who) ? 5 : 0) - (resisted.includes(person.who) ? 7 : 0), 1, 100, person.level),
        }));
        const who = playerIn(players, raw?.offer?.who);
        const name = text(raw?.offer?.name, 60);
        const isNew = who && name && before.rest <= 0 && !people.some(person => person.who === who);
        if (isNew) return { offer: { who, name, from: text(raw.offer.from, 60) || 'something dark', price: text(raw.offer.price, 160) }, rest: OFFER_REST, people };
        const rest = Math.max(0, before.rest - 1);
        return { offer: rest > OFFER_REST - OFFER_STAYS ? before.offer : null, rest, people };
    },
    record: ({ people }) => people.map(({ who, name }) => ({ who, name })),
});

const corruptionNote = ({ tracker }) => {
    const { people, offer, refused } = tracker?.corruption ?? { people: [] };
    const answer = offer ? `${offer.who} was offered ${offer.name} by ${offer.from}. They did not take it yet, so it is not theirs and they cannot use it.`
        : refused ? `${refused.who} refused ${refused.name}, which ${refused.from} offered them.` : '';
    if (!people.length && answer) return `[Forbidden power: ${answer} Never make them take it.]`;
    if (!people.length) return '[Now and then, when a player is desperate or greedy enough, something forbidden may offer them power. It makes the offer once, openly, and never forces it on them. Leave the answer to the player. Most replies have nothing of the kind.]';
    const say = ({ who, name, from, level }) => {
        const start = `${who} carries ${name}, given by ${from}. It makes them stronger, and it wants something.`;
        if (level >= 75) return `${start} It has grown strong enough to act: in each reply you may have ${who} do or say one thing they did not choose, because ${name} wants it. Make clear that it was not them.`;
        if (level >= ACTS_AT) return `${start} It is getting a hold on them: now and then you may have ${who} do one small thing they did not choose, such as a hand that closes too hard or a word that slips out. Make clear that it was not them.`;
        if (level >= 25) return `${start} It pulls at them. Describe what it wants them to do and how good that would feel, but leave the choice to ${who}.`;
        return `${start} So far it only whispers.`;
    };
    return `[Forbidden power:
${[...people.map(say), answer].filter(Boolean).join('\n')}
What it makes them do never kills a player, never ends the story for them, and can always be answered by the player afterwards.]`;
};

// Oaths
const MAX_OATHS = 20;
const OATH_BONUS = [4, 8, 14];
const BROKEN_COST = 15;
const PAYS_FOR = 12;
export const MAX_OATH = 120;
const openOath = (tracker, name) => (tracker?.oaths ?? []).find(({ who, end }) => same(who, name) && !end) ?? null;
const paysFor = (tracker, name) => Math.max(0, ...(tracker?.oaths ?? []).filter(({ who, end }) => same(who, name) && end === 'broken').map(({ left }) => left));
// Works on the list everyone sees as well, so the screen and the host agree on it.
export const mayStillSwear = (oaths, name) => !openOath({ oaths }, name) && !paysFor({ oaths }, name);
// In percent: above 0 while an oath is kept, below 0 while someone pays for a broken one.
export function oathForce(tracker, name) {
    if (!isOn('oaths')) return 0;
    if (paysFor(tracker, name)) return -BROKEN_COST;
    const oath = openOath(tracker, name);
    return OATH_BONUS[oath?.weight - 1] ?? 0;
}

const oaths = extra({
    id: 'oaths', key: 'oaths', start: [],
    format: '"oaths":{"weighed":[{"n","weight"}],"ended":[{"n","how","what"}]}',
    rules: () => '"oaths" are about vows from the records, by their number "n". "weighed" is for each oath with weight 0: "weight" is how hard it is to keep for this player in this story, from 1 (costs them nothing) to 3 (will cost them dearly again and again). "ended" is for an oath that was settled in the latest reply: "how" is "broken" when the player really did what they swore not to do, or gave up what they swore to do, whatever their reason. It is "fulfilled" when an oath with a goal was reached. Being tempted, talking about it or being forced by someone else breaks nothing. "what" is one short sentence on what happened.',
    read(raw, before) {
        const number = item => whole(item?.n, 1, 9999, 0);
        return before.map(oath => {
            if (oath.end) return { ...oath, left: Math.max(0, oath.left - 1) };
            const ended = list(raw?.ended).find(item => number(item) === oath.n && ['broken', 'fulfilled'].includes(item.how));
            const weighed = oath.weight || whole(list(raw?.weighed).find(item => number(item) === oath.n)?.weight, 1, OATH_BONUS.length, 0);
            return { ...oath, weight: weighed, ...(ended ? { end: ended.how, what: text(ended.what, 160), left: ended.how === 'broken' ? PAYS_FOR : 0 } : {}) };
        });
    },
    record: items => items.filter(({ end }) => !end).map(({ n, who, vow, weight }) => ({ n, who, vow, weight })),
});

const oathsNote = ({ tracker }) => {
    const lines = (tracker?.oaths ?? []).flatMap(({ who, vow, end, what, left }) => {
        if (!end) return [`${who} swore: "${vow}" The oath makes them stronger while they keep it.`];
        return end === 'broken' && left ? [`${who} broke their oath "${vow}" ${what} They are weaker for it, and feel it.`] : [];
    });
    return lines.length ? `[Oaths:
${lines.join('\n')}
Now and then put an oath to the test with a situation in which keeping it hurts. Never break it for them, and never warn them that something would break it.]` : '';
};

// Keepsakes
const MAX_KEEPSAKES = 24;
const PER_PLAYER = 3;
export const keepsakeOf = (tracker, name) => (isOn('keepsakes') ? (tracker?.keepsakes ?? []).find(({ who, used }) => same(who, name) && !used) ?? null : null);

const keepsakes = extra({
    id: 'keepsakes', key: 'keepsakes', start: [],
    format: '"keepsakes":{"got":[{"who","item","memory"}],"broke":[{"who","item"}]}',
    rules: () => '"keepsakes" are small things a player carries because of a memory, such as a ribbon, a coin or a letter. "got" is only for one a player received or decided to keep in the latest reply because of someone or something that mattered: "item" in one to five words and "memory" in one short sentence. Loot, weapons and useful gear are none. "broke" is for one from the records that saved its owner from death in the latest reply, or was destroyed.',
    read(raw, before, { players }) {
        let now = before;
        for (const item of list(raw?.broke)) now = breakKeepsake(now, { who: playerIn(players, item?.who), item: text(item?.item, 60) });
        for (const item of list(raw?.got).slice(0, 2)) {
            const found = { who: playerIn(players, item?.who), item: text(item?.item, 60), memory: text(item?.memory, 160), used: false };
            const own = now.filter(({ who }) => who === found.who);
            if (found.who && found.item && found.memory && own.filter(({ used }) => !used).length < PER_PLAYER && !own.some(other => same(other.item, found.item))) now = [...now, found];
        }
        return now.slice(-MAX_KEEPSAKES);
    },
    record: items => items.filter(({ used }) => !used).map(({ who, item }) => ({ who, item })),
});
const breakKeepsake = (items, { who, item }) => items.map(other => (other.who === who && same(other.item, item) ? { ...other, used: true } : other));

const keepsakesNote = ({ tracker }) => {
    const all = tracker?.keepsakes ?? [];
    const lines = all.slice(-12).map(({ who, item, memory, used }) => `${who}: ${item}. ${memory}${used ? ' It took a blow for them and is broken now.' : ''}`);
    return lines.length ? `[Keepsakes the players carry, and why:
${lines.join('\n')}
They can come up in quiet moments. One that is not broken can save its owner from certain death once, in a way that fits what it is, and then it is gone.]` : '';
};

// Breaking point
const SNAP_AT = 100;
const SNAP_REPLIES = 4;
const AFTER_SNAP = 25;
export const strainOf = (tracker, name) => (isOn('breaking') ? (tracker?.strain ?? []).find(({ who }) => same(who, name)) ?? { who: name, strain: 0, why: '', snapped: 0 } : null);

function addStrain(people, { who, change, why = '' }) {
    const old = people.find(person => person.who === who) ?? { who, strain: 0, why: '', snapped: 0 };
    if (old.snapped) return people;
    const strain = whole(old.strain + change, 0, SNAP_AT, old.strain);
    const next = { ...old, strain, why: change > 0 && why ? why : old.why, snapped: strain >= SNAP_AT ? SNAP_REPLIES : 0 };
    return [...people.filter(person => person.who !== who), next];
}

const strain = extra({
    id: 'breaking', key: 'strain', start: [],
    format: '"strain":[{"who","change","why"}]',
    rules: () => '"strain" is how much loss a player has to carry. "change" is what the latest reply added: 5 to 10 for something painful, up to 30 for losing someone or something they lived for, and -5 to -20 when somebody truly comforted them or a loss was made good. Danger, small wounds and arguments add nothing. "why" is one short sentence. Leave it out when nothing changed.',
    read(raw, before, { players }) {
        let now = before.map(person => {
            if (!person.snapped) return { ...person, strain: Math.max(0, person.strain - 1) };
            return person.snapped === 1 ? { ...person, snapped: 0, strain: AFTER_SNAP } : { ...person, snapped: person.snapped - 1 };
        });
        // Someone who came back to their senses just now gets this reply to breathe.
        const calmed = before.filter(({ snapped }) => snapped).map(({ who }) => who);
        for (const item of list(raw).slice(0, 8)) {
            const change = whole(item?.change, -20, 30, 0);
            for (const who of change ? whoIn(players, item.who) : []) if (!calmed.includes(who)) now = addStrain(now, { who, change, why: text(item.why, 160) });
        }
        return now;
    },
    record: people => people.map(({ who, strain: value, snapped }) => ({ who, strain: value, snapped: snapped > 0 })),
});

const strainNote = ({ tracker }) => {
    const lines = (tracker?.strain ?? []).flatMap(({ who, strain: value, why, snapped }) => {
        if (snapped) return [`${who} has snapped. ${why} They are stronger and more dangerous than ever, and not in control. In each reply you may have ${who} do one thing out of grief or rage that they did not choose, such as breaking something, striking first or shouting what they never wanted to say. It never kills a player.${snapped === 1 ? ' By the end of this reply it leaves them, empty and exhausted.' : ''}`];
        return value >= 60 ? [`${who} is close to breaking. ${why} Let it show in small things: shaking hands, a voice that cracks, no sleep. Do not break them yet.`] : [];
    });
    return lines.length ? `[${lines.join('\n')}]` : '';
};

// Trust. Every two players share one number, and strangers start in the middle.
const TRUST_START = 50;
const TRUST_NAMES = [[80, 'Would die for each other'], [60, 'Trust each other'], [40, 'Get along'], [20, 'Wary'], [0, 'Expect a knife in the back']];
export const trustName = value => TRUST_NAMES.find(([from]) => value >= from)[1];
const isPair = (pair, a, b) => (same(pair.a, a) && same(pair.b, b)) || (same(pair.a, b) && same(pair.b, a));
export const trustOf = (tracker, a, b) => (isOn('trust') ? (tracker?.trust ?? []).find(pair => isPair(pair, a, b))?.value ?? TRUST_START : TRUST_START);
// How much better or worse two people work together, from 0.8 to 1.2.
export const trustForce = value => 0.8 + 0.4 * value / 100;

function addTrust(pairs, { a, b, change, why }) {
    const old = pairs.find(pair => isPair(pair, a, b)) ?? { a, b, value: TRUST_START, why: '' };
    return [...pairs.filter(pair => pair !== old), { ...old, value: whole(old.value + change, 0, 100, old.value), why: why || old.why }];
}

const trust = extra({
    id: 'trust', key: 'trust', start: [],
    format: '"trust":[{"a","b","change","why"}]',
    rules: () => '"trust" is between two players, "a" and "b". Only when one of them did something in the latest reply that changes how far they can rely on each other: 3 to 8 for standing up for the other, up to 20 for risking their life, -3 to -10 for lying to them or leaving them alone, down to -25 for a real betrayal. Jokes and teasing change nothing. "why" is one short sentence.',
    read(raw, before, { players }) {
        let now = before;
        for (const item of list(raw).slice(0, 10)) {
            const [a, b] = [playerIn(players, item?.a), playerIn(players, item?.b)];
            const change = whole(item?.change, -25, 20, 0);
            if (a && b && a !== b && change) now = addTrust(now, { a, b, change, why: text(item.why, 160) });
        }
        return now;
    },
    record: pairs => pairs.map(({ a, b, value }) => ({ a, b, value })),
});

const trustNote = ({ tracker }) => {
    const lines = (tracker?.trust ?? []).filter(({ value }) => value >= 60 || value < 40).map(({ a, b, value, why }) => `${a} and ${b}: ${trustName(value).toLowerCase()} (${value} of 100).${why ? ` ${why}` : ''}`);
    return lines.length ? `[How far the players can rely on each other:
${lines.join('\n')}
Others can see it: how close they stand, who watches whose back, and who could be turned against whom. How the players themselves feel is up to them.]` : '';
};

// Deeds are what fights and the players' own buttons change. They wait for the next reply and are put into the stats before the AI reports on it.
const DEEDS = {
    scar: ['scars', 'scars', [], addScar],
    // When the reply with the offer was written anew, there may be nothing to answer anymore.
    accept: ['corruption', 'corruption', corruptionStart(), (value, { offer }) => (isOffer(value, offer) ? { ...value, offer: null, people: [...value.people, { ...offer, level: ACCEPTED_AT }] } : value)],
    refuse: ['corruption', 'corruption', corruptionStart(), (value, { offer }) => (isOffer(value, offer) ? { ...value, offer: null, refused: offer } : value)],
    corrupt: ['corruption', 'corruption', corruptionStart(), (value, { who, change }) => ({ ...value, people: value.people.map(person => (person.who === who ? { ...person, level: whole(person.level + change, 1, 100, person.level) } : person)) })],
    swear: ['oaths', 'oaths', [], (items, { who, vow }) => [...items, { n: nextNumber(items), who, vow, weight: 0, end: '', what: '', left: 0 }].slice(-MAX_OATHS)],
    keepsake: ['keepsakes', 'keepsakes', [], breakKeepsake],
    strain: ['breaking', 'strain', [], addStrain],
    trust: ['trust', 'trust', [], addTrust],
    practice: ['signature', 'signature', [], addPractice],
    evolve: ['signature', 'signature', [], evolveMove],
    ...FAREWELL_DEEDS,
};
function corruptionStart() { return { offer: null, rest: 0, people: [] }; }
function isOffer({ offer }, { who, name: power }) { return offer?.who === who && offer.name === power; }

// Before the first reply there are no records yet, so they begin empty.
const BLANK = { scene: { place: '', date: '', time: '', weather: '', state: '' }, people: [], goals: [], fight: false, card: '' };
// Only what happens while its idea is on counts. It is asked right away, so switching the idea off later loses nothing.
export const countedDeeds = deeds => deeds.filter(({ kind }) => [DEEDS[kind][0]].flat().some(isOn));
export function applyDeeds(tracker, deeds) {
    if (!deeds.length) return tracker;
    const copy = { ...tracker ?? BLANK };
    for (const deed of deeds) {
        const [, key, start, write] = DEEDS[deed.kind];
        copy[key] = write(copy[key] ?? start, deed);
    }
    return copy;
}

// What a player asked for with a button, or null when they cannot have it.
export function planDeed(tracker, who, wish) {
    if (isFarewell(wish?.do)) return planFarewell(tracker, who, wish);
    if (['accept', 'refuse'].includes(wish?.do)) {
        const offer = offerIn(tracker);
        return offer?.who === who ? { kind: wish.do, offer } : null;
    }
    const vow = text(wish?.text, MAX_OATH);
    return wish?.do === 'swear' && isOn('oaths') && vow && mayStillSwear(tracker?.oaths, who) ? { kind: 'swear', who, vow } : null;
}

// What a finished fight did to the players on top of its result. "fate" is what a lost fight cost already, see fate.js.
const LOST_STRAIN = 12;
const DUEL_TRUST = -12;
export function fightDeeds(fight, fate, tracker, random = Math.random) {
    const deeds = [...fight.deeds ?? []];
    if (fight.duel) {
        const [a, b] = fight.duel.units.map(({ name }) => name);
        return { deeds: [...deeds, { kind: 'trust', a, b, change: DUEL_TRUST, why: 'They fought a duel against each other.' }], text: '', fact: '' };
    }
    if (fight.outcome !== 'defeat' || !fight.party.length) return { deeds, text: '', fact: '' };
    for (const { name } of fight.party) deeds.push({ kind: 'strain', who: name, change: LOST_STRAIN, why: 'The whole party was beaten.' });
    if (!isOn('scars')) return { deeds, text: '', fact: '' };
    const had = tracker?.scars ?? [];
    // One mark from one fight: when losing already left a scar, this is the same one.
    const who = fate?.kind === 'scarred' ? fate.names[0] : fight.party[Math.floor(random() * fight.party.length)].name;
    const mark = fate?.kind === 'scarred' && !had.some(scar => scar.who === who && scar.mark === fate.mark) ? fate.mark : pickScar(had, who, random);
    if (!mark || had.filter(scar => scar.who === who).length >= MAX_SCARS) return { deeds, text: '', fact: '' };
    const winner = fight.enemies.find(unit => unit.hp > 0)?.name ?? 'the enemy';
    return {
        deeds: [...deeds, { kind: 'scar', who, mark, why: `From losing to ${winner}.` }],
        text: `${who} has a new scar. ${mark}: ${SCARS[mark].downText}. ${SCARS[mark].upText}.`,
        fact: fate?.kind === 'scarred' && fate.mark === mark ? '' : `${who} will carry a scar from this for life: ${mark.toLowerCase()}.`,
    };
}

// Players the AI may move a little, against the rule that it never writes for them.
export const driven = tracker => [
    ...(isOn('corruption') ? tracker?.corruption?.people.filter(({ level }) => level >= ACTS_AT).map(({ who }) => who) ?? [] : []),
    ...(isOn('breaking') ? tracker?.strain?.filter(({ snapped }) => snapped).map(({ who }) => who) ?? [] : []),
].filter((who, index, all) => all.indexOf(who) === index);

export const SELF_EXTRAS = [awakenings, scars, corruption, oaths, keepsakes, strain, trust, signatureExtra];
export const SELF_NOTES = [
    { id: 'awakenings', idea: 'awakenings', label: 'Awakenings', about: 'Who just became stronger, and through what.', depth: 3, write: awakeNote },
    { id: 'scars', idea: 'scars', label: 'Scars', about: 'The marks players carry from defeats.', depth: 4, write: scarsNote },
    { id: 'corruption', idea: 'corruption', label: 'Corruption', about: 'Who took forbidden power, and how much of a say it has.', depth: 2, write: corruptionNote },
    { id: 'oaths', idea: 'oaths', label: 'Oaths', about: 'What players swore, and who broke their word.', depth: 3, write: oathsNote },
    { id: 'keepsakes', idea: 'keepsakes', label: 'Keepsakes', about: 'The small things players carry, and the memory behind each.', depth: 4, write: keepsakesNote },
    { id: 'breaking', idea: 'breaking', label: 'Breaking point', about: 'Who is close to breaking, and who already did.', depth: 2, write: strainNote },
    { id: 'trust', idea: 'trust', label: 'Trust meter', about: 'Which players rely on each other, and which do not.', depth: 4, write: trustNote },
    { id: 'signature', idea: 'signature', label: 'Signature moves', about: 'The moves that evolved, and what they are called now.', depth: 4, write: signatureNote },
];

export function selfNews(now, before) {
    const news = [];
    if (isOn('awakenings')) for (const { who, what, from, to, age } of now?.awake ?? []) if (!age && !before?.awake?.some(item => item.who === who && item.what === what)) news.push({ name: `${who} awakened: ${from} to ${to}`, about: what });
    if (isOn('keepsakes')) for (const { who, item, memory } of now?.keepsakes ?? []) if (!before?.keepsakes?.some(other => other.who === who && same(other.item, item))) news.push({ name: `${who} keeps something: ${item}`, about: memory });
    if (isOn('oaths')) for (const { n, who, vow, end, what } of now?.oaths ?? []) if (end && !before?.oaths?.find(oath => oath.n === n)?.end) news.push({ name: end === 'broken' ? `${who} broke an oath` : `${who} fulfilled an oath`, about: what || vow });
    if (isOn('breaking')) for (const { who, why, snapped } of now?.strain ?? []) if (snapped && !before?.strain?.find(person => person.who === who)?.snapped) news.push({ name: `${who} snapped`, about: why });
    if (isOn('signature')) news.push(...signatureNews(now?.signature, before?.signature));
    return news;
}

export const SHOWN_SELF = {
    awakenings: ['awake', items => items.map(({ who, what, from, to }) => ({ who, what, from, to }))],
    scars: ['scars', items => items.map(({ who, mark, why }) => ({ who, mark, why }))],
    corruption: ['corruption', ({ offer, people }) => ({ offer, people })],
    oaths: ['oaths', items => items.map(({ who, vow, weight, end, what, left }) => ({ who, vow, weight, end, what, left }))],
    keepsakes: ['keepsakes', items => items],
    breaking: ['strain', people => people.filter(({ strain: value }) => value > 0)],
    trust: ['trust', pairs => pairs],
    signature: ['signature', shownSignature],
};

const name = value => text(value, 80);
const tier = value => (TIERS.includes(value) ? value : '');
const cleanPower = item => ({ who: name(item.who), name: text(item.name, 60), from: text(item.from, 60), price: text(item.price, 160) });
export const CLEAN_SELF = {
    awakenings: raw => rows(raw, MAX_AWAKE, item => ({ who: name(item.who), what: text(item.what, 160), from: tier(item.from), to: tier(item.to) })),
    scars: raw => rows(raw, 60, item => ({ who: name(item.who), mark: text(item.mark, 60), why: text(item.why, 160) })).filter(({ mark }) => Object.hasOwn(SCARS, mark)),
    corruption: raw => ({ offer: text(raw.offer?.name, 60) ? cleanPower(raw.offer) : null, people: rows(raw.people, 10, item => ({ ...cleanPower(item), level: whole(item.level, 1, 100, 1) })) }),
    oaths: raw => rows(raw, MAX_OATHS, item => ({ who: name(item.who), vow: text(item.vow, MAX_OATH), weight: whole(item.weight, 0, OATH_BONUS.length, 0), end: ['broken', 'fulfilled'].includes(item.end) ? item.end : '', what: text(item.what, 160), left: whole(item.left, 0, PAYS_FOR, 0) })),
    keepsakes: raw => rows(raw, MAX_KEEPSAKES, item => ({ who: name(item.who), item: text(item.item, 60), memory: text(item.memory, 160), used: item.used === true })),
    breaking: raw => rows(raw, 10, item => ({ who: name(item.who), strain: whole(item.strain, 0, SNAP_AT, 0), why: text(item.why, 160), snapped: whole(item.snapped, 0, SNAP_REPLIES, 0) })),
    trust: raw => rows(raw, 45, item => ({ a: name(item.a), b: name(item.b), value: whole(item.value, 0, 100, TRUST_START), why: text(item.why, 160) })),
    signature: cleanSignature,
};

// For the screen.
export const scarText = mark => [SCARS[mark].downText, SCARS[mark].upText];
export function oathText({ weight, end, left }) {
    if (end === 'broken') return left ? `Broken. ${signed(-BROKEN_COST)} damage for ${left} more ${left === 1 ? 'reply' : 'replies'}` : 'Broken and paid for';
    if (end) return 'Fulfilled';
    return weight ? `Kept so far. ${signed(OATH_BONUS[weight - 1])} damage` : 'Just sworn. The next reply decides how much it is worth';
}
