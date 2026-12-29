// How the world remembers the party: titles, reputation, bounties, the doom clock, lies, ruins, lives elsewhere and choices.
// The AI only reports what happened. Every number is kept here, so it cannot jump around or be forgotten.
import { isOn } from '../ideas.js';
import { list, text, whole } from '../reply.js';
import { cleanPast } from './past.js';
import { extra, nextNumber, playerIn, rows, same, whoIn, words } from './record.js';
import { cleanFarewell } from './farewell.js';
import { cleanQuotes } from './quotes.js';
import { CLEAN_SELF, SHOWN_SELF } from './self.js';
import { cleanTrial, isAcquitted, shownTrial, trialExtra, TRIAL_NOTE, trialNews } from './trial.js';
import { CLEAN_BOOK } from './wrap.js';

// Titles
const MAX_TITLES = 24;

const titles = extra({
    id: 'titles', key: 'titles', start: [],
    format: '"titles":[{"who","name","why"}]',
    rules: () => '"titles" are names people give a player for a deed, such as "Kingbreaker". Give one only when a player did something in the latest reply that people would still talk about in a year. Most replies have none. "name" is one to four words that come from the deed itself, and "why" is one short sentence about it. A shameful deed can earn a shameful name. Never repeat a title from the records.',
    read(raw, before, { players }) {
        const added = [];
        for (const item of list(raw)) {
            const title = { who: playerIn(players, item?.who), name: text(item?.name, 40), why: text(item?.why, 160) };
            if (title.who && title.name && !added.some(({ who }) => who === title.who) && ![...before, ...added].some(({ name }) => same(name, title.name))) added.push(title);
        }
        return [...before, ...added].slice(-MAX_TITLES);
    },
    record: items => items.map(({ who, name }) => ({ who, name })),
});

export const titleOf = (tracker, name) => (isOn('titles') ? tracker?.titles?.findLast(({ who }) => same(who, name))?.name ?? '' : '');

const titlesNote = ({ tracker, players }) => {
    const lines = players.map(({ name }) => [name, (tracker?.titles ?? []).filter(({ who }) => same(who, name))]).filter(([, had]) => had.length)
        .map(([name, had]) => `${name}: ${had.slice(-3).reverse().map(title => `"${title.name}" (${title.why})`).join(', ')}`);
    return lines.length ? `[What people call the players, the newest name first:
${lines.join('\n')}
Word of this has travelled. People who could have heard of it use the name and react to it with awe, fear, envy or doubt, whatever fits them. Someone who could not know it does not.]` : '';
};

// Reputation
const MAX_PLACES = 24;
const KINDS = ['place', 'group', 'person'];
const STANDINGS = [[60, 'Hero'], [20, 'Liked'], [-19, 'Known'], [-59, 'Disliked'], [-100, 'Monster']];
export const standingOf = value => STANDINGS.find(([from]) => value >= from)[1];

const reputation = extra({
    id: 'reputation', key: 'fame', start: [],
    format: '"fame":[{"with","kind","who","change","why"}]',
    rules: () => '"fame" says who thinks differently of a player after the latest reply, and only if they saw it or could have heard of it. "with" is the exact name of a town, a group or a character, and "kind" is "place", "group" or "person". "who" is a player, or "all" for the whole party. "change" goes from -30 (a crime against them) to 30 (saved them), and is usually below 10. "why" is one short sentence. The same deed can raise it in one place and lower it in another.',
    read(raw, before, { players }) {
        const places = structuredClone(before);
        for (const item of list(raw)) {
            const name = text(item?.with, 60);
            const change = whole(item?.change, -30, 30, 0);
            const who = whoIn(players, item?.who);
            if (!name || !change || !who.length || playerIn(players, name)) continue;
            const known = places.findIndex(place => same(place.with, name));
            const [place] = known < 0 ? [{ with: name, kind: KINDS.includes(item.kind) ? item.kind : 'place', standing: {}, why: '' }] : places.splice(known, 1);
            for (const player of who) place.standing[player] = whole((place.standing[player] ?? 0) + change, -100, 100, 0);
            place.why = text(item.why, 160) || place.why;
            places.push(place);
        }
        return places.slice(-MAX_PLACES);
    },
    record: places => places.map(({ with: name, standing }) => ({ with: name, standing })),
});

const reputationNote = ({ tracker }) => {
    const lines = (tracker?.fame ?? []).map(({ with: name, standing, why }) => `${name}: ${Object.entries(standing).map(([who, value]) => `${who} ${standingOf(value).toLowerCase()} (${value})`).join(', ')}.${why ? ` Last reason: ${why}` : ''}`);
    return lines.length ? `[What each place, group and person thinks of the players, from -100 (a monster) to 100 (a hero):
${lines.join('\n')}
Let it show in how people greet them, what they charge, what they offer and what they refuse. A good name in one place counts for nothing where nobody has heard of it.]` : '';
};

// Wanted posters
const PRICES = [100, 400, 1500, 6000, 25000];
const MAX_CRIMES = 10;

const wanted = extra({
    id: 'wanted', key: 'wanted', start: { coin: '', people: [] },
    format: '"wanted":{"coin","crimes":[{"who","what","weight"}],"cleared":[]}',
    rules: () => `"wanted" is about the law. "crimes" are those a player committed in the latest reply that were witnessed or left proof, and that the law or a ruler here would punish. Self-defence is none. "what" is two to six words as they would stand on a poster, such as "Theft of the royal sword". "weight" goes from 1 (petty) to ${PRICES.length} (against the whole realm). "coin" is what money is called in this world. "cleared" names the players who were pardoned, paid their bounty or served their sentence in the latest reply.`,
    read(raw, before, { players, known: earlier }) {
        const cleared = list(raw?.cleared).flatMap(name => whoIn(players, name));
        const people = before.people.filter(({ who }) => !cleared.includes(who) && !(isOn('trials') && isAcquitted(earlier, who))).map(person => ({ ...person, crimes: [...person.crimes] }));
        for (const item of list(raw?.crimes)) {
            const what = text(item?.what, 70);
            const bounty = PRICES[whole(item?.weight, 1, PRICES.length, 1) - 1];
            for (const who of what ? whoIn(players, item.who) : []) {
                let person = people.find(other => other.who === who);
                if (!person) people.push(person = { who, bounty: 0, crimes: [] });
                if (person.crimes.some(crime => same(crime, what))) continue;
                person.bounty += bounty;
                person.crimes = [...person.crimes, what].slice(-MAX_CRIMES);
            }
        }
        return { coin: before.coin || text(raw?.coin, 20), people };
    },
    record: value => value,
});

export const bountyOf = (tracker, name) => (isOn('wanted') ? tracker?.wanted?.people.find(({ who }) => same(who, name)) ?? null : null);

const wantedNote = ({ tracker }) => {
    const { coin, people } = tracker?.wanted ?? { people: [] };
    const danger = bounty => (bounty >= 25000 ? 'famous killers and whole armies look for them' : bounty >= 5000 ? 'skilled bounty hunters are after them' : bounty >= 1000 ? 'guards know the face and some hunters try their luck' : 'guards may recognise them');
    return people.length ? `[Wanted by the law. Posters with their faces hang in towns:
${people.map(({ who, bounty, crimes }) => `${who}: ${bounty} ${coin || 'coins'} for ${crimes.join(', ')}. ${danger(bounty)}.`).join('\n')}
Now and then someone recognises them, and acts on it in a way that suits them. Not every scene is about this.]` : '';
};

// Doom clock
export const MIDNIGHT = 12;
const BEATS_PER_HOUR = 5;
const REST_AFTER = 6;

const doom = extra({
    id: 'doom', key: 'doom', start: null,
    format: '"doom":{"name","about","move","why"}',
    rules: () => `"doom" is a clock that counts down to something terrible. When the records hold none, or the last one struck, choose what is coming: it must grow out of this story and be something the players could still prevent. "name" is a title of two to five words and "about" is one sentence on what happens when time runs out. While a clock runs, leave those two out. "move" is how the latest reply moved it: 1 or 2 when the players made a choice that brings it closer, -1 when they truly held it back, otherwise 0. Time passes by itself, so do not count that. "why" is one short sentence on what moved it, only if "move" is not 0.`,
    read(raw, before) {
        const name = text(raw?.name, 60);
        const about = text(raw?.about, 200);
        const begin = () => (name && about ? { name, about, hour: 1, beats: 0, why: '', struck: false } : before);
        if (!before) return begin() ?? undefined;
        if (before.struck) return before.beats >= REST_AFTER && !same(name, before.name) && name ? begin() : { ...before, beats: before.beats + 1 };
        // The reply that was just written is the one in which it happened.
        if (before.hour >= MIDNIGHT) return { ...before, struck: true, beats: 0 };
        const move = whole(raw?.move, -1, 2, 0);
        const ticks = (before.beats + 1) % BEATS_PER_HOUR === 0 ? 1 : 0;
        return { ...before, beats: before.beats + 1, hour: whole(before.hour + move + ticks, 0, MIDNIGHT, before.hour), why: move ? text(raw?.why, 160) : before.why };
    },
    record: ({ name, about, hour, struck }) => ({ name, about, hour, outOf: MIDNIGHT, struck }),
});

const doomNote = ({ tracker }) => {
    const clock = tracker?.doom;
    if (!clock) return '';
    if (clock.struck) return `[This has happened and cannot be undone: ${clock.name}. ${clock.about} The world lives with what it left behind.]`;
    if (clock.hour >= MIDNIGHT) return `[Time has run out: ${clock.name}. ${clock.about} It happens now, in this reply. Do not delay it, soften it or let it be stopped at the last moment. Leave the players alive and able to act in what comes after.]`;
    const left = MIDNIGHT - clock.hour;
    return `[Something terrible is coming: ${clock.name}. ${clock.about} It is ${left} of ${MIDNIGHT} hours away${left <= 3 ? ', and by now nobody can overlook the signs' : left <= 7 ? ', and the signs are getting clearer' : ', and there are only small signs of it'}. Do not let it happen before its time. Never name the number of hours.]`;
};

// Lies
const MAX_LIES = 12;
const TRAVELS_AT = 2;
const CAUGHT_AT = 7;

const lies = extra({
    id: 'lies', key: 'lies', start: [],
    format: '"lies":{"told":[{"who","to","lie","truth"}],"heard":[{"n","by"}],"ended":[{"n","how"}]}',
    rules: () => '"lies" are about what players say to other characters. "told" is only for a real lie a player told in the latest reply that someone believed and that would matter if it came out: "to" is who heard it, "lie" is what was claimed and "truth" is what is really so, each in one short sentence. A bluff in a fight, a joke or a lie between players is none. "heard" is for a lie from the records that reached another character in the latest reply, with its number as "n" and their name as "by". "ended" is for a lie from the records that was settled: "exposed" when the truth came out, or "believed" when the player was confronted with it and talked their way out.',
    read(raw, before, { players }) {
        const known = before.map(lie => {
            if (lie.end) return lie;
            const how = list(raw?.ended).find(item => whole(item?.n, 1, 9999, 0) === lie.n)?.how;
            const heard = lie.age + 1 >= TRAVELS_AT ? list(raw?.heard).filter(item => whole(item?.n, 1, 9999, 0) === lie.n).map(item => text(item.by, 60)).filter(name => name && !playerIn(players, name)) : [];
            return { ...lie, age: lie.age + 1, heard: [...lie.heard, ...heard].filter((name, index, all) => all.findIndex(other => same(other, name)) === index).slice(0, 8), end: ['exposed', 'believed'].includes(how) ? how : '' };
        });
        for (const item of list(raw?.told).slice(0, 2)) {
            const lie = { n: nextNumber(known), who: playerIn(players, item?.who), lie: text(item?.lie, 160), truth: text(item?.truth, 160), age: 0, heard: [text(item?.to, 60)].filter(Boolean), end: '' };
            if (lie.who && lie.lie && lie.truth && lie.heard.length && !known.some(other => same(other.lie, lie.lie))) known.push(lie);
        }
        // The settled ones go first when there are too many.
        const over = known.length - MAX_LIES;
        const dropped = over > 0 ? [...known.filter(({ end }) => end), ...known.filter(({ end }) => !end)].slice(0, over) : [];
        return known.filter(lie => !dropped.includes(lie));
    },
    record: items => items.filter(({ end }) => !end).map(({ n, who, lie, truth, heard }) => ({ n, who, lie, truth, heard })),
});

const liesNote = ({ tracker }) => {
    const open = (tracker?.lies ?? []).filter(({ end }) => !end);
    const caught = open.find(({ age }) => age >= CAUGHT_AT);
    const lines = open.map(lie => `${lie.who} told ${lie.heard[0]}: ${lie.lie} The truth: ${lie.truth}${lie.heard.length > 1 ? ` It also reached ${lie.heard.slice(1).join(', ')}.` : ''}${lie === caught ? ' It has gone far enough: as soon as it fits, someone who knows better confronts them with it.' : lie.age >= TRAVELS_AT ? ' It is spreading: others may repeat it, a little changed each time.' : ''}`);
    return lines.length ? `[Lies the players told that people still believe:
${lines.join('\n')}
Whoever heard a lie acts as if it were true. Someone who was not told it, or could not have heard it from others, knows nothing of it. Never point out that it is a lie.]` : '';
};

// Ruins
const MAX_RUINS = 16;

const ruins = extra({
    id: 'ruins', key: 'ruins', start: [],
    format: '"ruins":[{"place","what","who","feeling","mended"}]',
    rules: () => '"ruins" are places that were wrecked or badly changed through what the players did in the latest reply. "place" is its exact name, "what" is one short sentence on how it looks now, "who" is the player who caused it or "all", and "feeling" is one short sentence on how the people there remember it. "mended" is true only when a place from the records was truly rebuilt in the latest reply. A broken chair is no ruin.',
    read(raw, before, { players }) {
        const places = [...before];
        for (const item of list(raw)) {
            const name = text(item?.place, 80);
            const known = places.findIndex(({ place }) => same(place, name));
            const what = text(item?.what, 160);
            if (known >= 0 && item.mended === true) {
                places[known] = { ...places[known], mended: true, what: what || places[known].what };
                continue;
            }
            const who = whoIn(players, item?.who);
            if (!name || !what || !who.length || item.mended === true) continue;
            const ruin = { place: name, what, who: known < 0 ? who : [...new Set([...places[known].who, ...who])], feeling: text(item.feeling, 160) || places[known]?.feeling || '', mended: false };
            places.splice(known < 0 ? places.length : known, 1, ruin);
        }
        return places.slice(-MAX_RUINS);
    },
    record: places => places.map(({ place, what, mended }) => ({ place, what, mended })),
});

const ruinsNote = ({ tracker }) => {
    const lines = (tracker?.ruins ?? []).map(({ place, what, who, feeling, mended }) => `${place}: ${what}${mended ? ' It has been rebuilt since, but the marks still show.' : ''} Caused by ${who.join(', ')}.${feeling ? ` ${feeling}` : ''}`);
    return lines.length ? `[Places the players left their mark on:
${lines.join('\n')}
They stay this way until someone really rebuilds them. People there remember who did it and why, and treat them accordingly.]` : '';
};

// Living NPCs. What happened stays unknown to the players until they meet that person again.
const MAX_LIVES = 14;
const MAX_LOG = 4;

const lives = extra({
    id: 'lives', key: 'lives', start: [],
    format: '"lives":[{"name","did"}]',
    rules: () => '"lives" says what characters who are not in the scene did meanwhile, for at most 2 of them, and only when enough time passed for something to happen. Pick whoever has waited longest. "did" is one short past-tense sentence about a real step in their own life that follows from who they are and what they want: they move, fall ill, marry, lose, win, plan. It should change something the players will notice when they meet again. Never make them die, and never let it involve a player.',
    read(raw, before, { people, known }) {
        const isHere = name => people.some(person => person.here && same(person.name, name));
        const others = [...(known?.people ?? []), ...people].filter(person => !person.player).map(({ name }) => name);
        const entries = before.map(entry => (isHere(entry.name) ? { ...entry, met: entry.met + entry.log.length, seen: [...entry.seen, ...entry.log].slice(-MAX_LOG), log: [] } : entry));
        for (const item of list(raw).slice(0, 2)) {
            const did = text(item?.did, 180);
            const name = [...entries.map(entry => entry.name), ...others].find(other => same(other, text(item?.name, 60)));
            if (!did || !name || isHere(name)) continue;
            const at = entries.findIndex(entry => same(entry.name, name));
            const [entry] = at < 0 ? [{ name, log: [], seen: [], met: 0 }] : entries.splice(at, 1);
            entries.push({ ...entry, log: [...entry.log, did].slice(-MAX_LOG) });
        }
        return entries.slice(-MAX_LIVES);
    },
    record: entries => entries.map(({ name, log, seen }) => ({ name, did: [...seen, ...log].slice(-MAX_LOG) })),
});

const livesNote = ({ tracker }) => {
    const lines = (tracker?.lives ?? []).filter(({ log }) => log.length).map(({ name, log }) => `${name}: ${log.join(' ')}`);
    return lines.length ? `[What happened to people since the players last saw them. The players do not know this:
${lines.join('\n')}
It is true. When one of them appears again, they have changed because of it, and it comes out through how they look, live and talk. Do not bring someone back only to tell it.]` : '';
};

// Butterfly effect
const MAX_CHOICES = 30;
const RECORDED = 10;

const choices = extra({
    id: 'butterfly', key: 'choices', start: [],
    format: '"choices":{"made":{"who","did","instead":[]},"results":[{"n","what"}]}',
    rules: () => '"choices" are about decisions the story could turn on. "made" is one a player made in the latest reply. Leave it out when there was none, as in most replies. "who" is the player or "all", "did" is what they chose in at most 12 words, and "instead" are 1 or 2 other things they could really have done, each in at most 12 words. "results" are for choices from the records: when something in the latest reply happened because of one, give its number as "n" and what came of it in one short sentence.',
    read(raw, before, { players, decision, offered }) {
        const known = before.map(choice => {
            const came = list(raw?.results).filter(item => whole(item?.n, 1, 9999, 0) === choice.n).map(item => text(item.what, 140)).filter(what => what && !choice.effects.includes(what));
            return came.length ? { ...choice, effects: [...choice.effects, ...came].slice(0, 4) } : choice;
        });
        const add = (who, did, instead) => {
            if (who && did && !known.some(choice => same(choice.did, did))) known.push({ n: nextNumber(known), who, did, instead: instead.filter(item => item && !same(item, did)).slice(0, 3), effects: [] });
        };
        // What the group voted for is a choice as well, and the other options are the paths they did not take.
        if (decision && offered.includes(decision)) add('Everyone', decision, offered);
        else {
            const who = whoIn(players, raw?.made?.who);
            add(who.length > 1 ? 'Everyone' : who[0], text(raw?.made?.did, 100), list(raw?.made?.instead).map(item => text(item, 100)));
        }
        return known.slice(-MAX_CHOICES);
    },
    record: items => items.slice(-RECORDED).map(({ n, who, did, effects }) => ({ n, who, did, effects })),
});

const choicesNote = ({ tracker }) => {
    const lines = (tracker?.choices ?? []).slice(-RECORDED).map(({ who, did, effects }) => `${who}: ${did}${effects.length ? ` What came of it: ${effects.join(' ')}` : ' Nothing came of it yet.'}`);
    return lines.length ? `[Choices that shaped this story:
${lines.join('\n')}
Let them matter. Small choices can come back much later in a way nobody expected, when it follows from what happened. Do not force one into every reply.]` : '';
};

export const REALM_EXTRAS = [titles, reputation, wanted, trialExtra, doom, lies, ruins, lives, choices];
export const REALM_NOTES = [
    { id: 'titles', idea: 'titles', label: 'Titles', about: 'What people call the players.', depth: 4, write: titlesNote },
    { id: 'reputation', idea: 'reputation', label: 'Reputation', about: 'What each place, group and person thinks of the players.', depth: 4, write: reputationNote },
    { id: 'wanted', idea: 'wanted', label: 'Wanted posters', about: 'Who is wanted, for how much and for what.', depth: 4, write: wantedNote },
    TRIAL_NOTE,
    { id: 'doom', idea: 'doom', label: 'Doom clock', about: 'What is coming and how close it is.', depth: 2, write: doomNote },
    { id: 'lies', idea: 'lies', hidden: true, label: 'Lies', about: 'Which lies people believe, and when someone finds out. The text stays closed so it does not spoil anything.', depth: 3, write: liesNote },
    { id: 'ruins', idea: 'ruins', label: 'Ruins of your past', about: 'The places you wrecked.', depth: 4, write: ruinsNote },
    { id: 'lives', idea: 'lives', hidden: true, label: 'Living characters', about: 'What people did while you were away. The text stays closed so it does not spoil anything.', depth: 4, write: livesNote },
    { id: 'butterfly', idea: 'butterfly', label: 'Butterfly effect', about: 'The choices that shaped the story, so they come back.', depth: 4, write: choicesNote },
];

// Pop-ups for what is new in "now": a title, or a player who is wanted for the first time.
export function realmNews(now, before) {
    const news = [];
    if (isOn('titles')) for (const { who, name, why } of now?.titles ?? []) if (!before?.titles?.some(title => same(title.name, name))) news.push({ name: `${who}, ${name}`, about: why });
    if (isOn('wanted')) for (const { who, crimes } of now?.wanted?.people ?? []) if (!before?.wanted?.people.some(person => person.who === who)) news.push({ name: `Wanted: ${who}`, about: crimes.at(-1) });
    if (isOn('trials')) news.push(...trialNews(now, before));
    return news;
}

// What everyone may see, the host included. What people did elsewhere only shows once they were met again.
export function shownRealm(tracker) {
    const parts = {
        doom: ['doom', value => ({ name: value.name, about: value.about, hour: value.hour, why: value.why, struck: value.struck })],
        titles: ['titles', value => value],
        reputation: ['fame', value => value],
        wanted: ['wanted', value => value],
        trials: ['trial', shownTrial],
        butterfly: ['choices', value => value],
        lies: ['lies', value => value.map(({ age, truth, ...lie }) => lie)],
        ruins: ['ruins', value => value],
        lives: ['lives', value => value.filter(({ seen }) => seen.length).map(({ name, seen }) => ({ name, seen }))],
        ...SHOWN_SELF,
    };
    return Object.entries(parts).filter(([id]) => isOn(id)).map(([id, [key, show]]) => ({ id, value: tracker?.[key] ? show(tracker[key]) : null }));
}

// The same at a friend, with only what the screen can show.
const CLEAN = {
    ...CLEAN_BOOK,
    ...CLEAN_SELF,
    farewell: cleanFarewell,
    past: cleanPast,
    quotes: cleanQuotes,
    trials: cleanTrial,
    doom: raw => (raw && text(raw.name, 60) ? { name: text(raw.name, 60), about: text(raw.about, 200), hour: whole(raw.hour, 0, MIDNIGHT, 0), why: text(raw.why, 160), struck: raw.struck === true } : null),
    titles: raw => rows(raw, MAX_TITLES, item => ({ who: text(item.who, 80), name: text(item.name, 40), why: text(item.why, 160) })),
    reputation: raw => rows(raw, MAX_PLACES, item => ({
        with: text(item.with, 60), kind: KINDS.includes(item.kind) ? item.kind : 'place', why: text(item.why, 160),
        standing: Object.fromEntries(Object.entries(item.standing ?? {}).slice(0, 10).map(([who, value]) => [text(who, 80), whole(value, -100, 100, 0)])),
    })),
    wanted: raw => ({ coin: text(raw?.coin, 20), people: rows(raw?.people, 10, item => ({ who: text(item.who, 80), bounty: whole(item.bounty, 0, 9999999, 0), crimes: words(item.crimes, MAX_CRIMES, 70) })) }),
    butterfly: raw => rows(raw, MAX_CHOICES, item => ({ n: whole(item.n, 1, 9999, 1), who: text(item.who, 80), did: text(item.did, 140), instead: words(item.instead, 3, 140), effects: words(item.effects, 4, 140) })),
    lies: raw => rows(raw, MAX_LIES, item => ({ n: whole(item.n, 1, 9999, 1), who: text(item.who, 80), lie: text(item.lie, 160), heard: words(item.heard, 8, 60), end: ['exposed', 'believed'].includes(item.end) ? item.end : '' })),
    ruins: raw => rows(raw, MAX_RUINS, item => ({ place: text(item.place, 80), what: text(item.what, 160), who: words(item.who, 10, 80), feeling: text(item.feeling, 160), mended: item.mended === true })),
    lives: raw => rows(raw, MAX_LIVES, item => ({ name: text(item.name, 80), seen: words(item.seen, MAX_LOG, 180) })),
};
export const cleanRealm = raw => rows(raw, 40, item => item).filter(({ id }) => Object.hasOwn(CLEAN, id)).map(({ id, value }) => ({ id, value: value ? CLEAN[id](value) : null }));
