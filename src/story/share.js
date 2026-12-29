// Shares a running story with friends. The host's story is the real one: friends get what they may see, and ask for the rest.
import { getBackground } from '../backgrounds.js';
import { createTalk, MAX_WORDS } from '../combat/chat.js';
import { createGuest } from '../combat/guest.js';
import { readTables } from '../games/games.js';
import { ART, cleanArt, cleanHTML, cleanPicture, cleanText, cleanWords, packPicture } from '../net/clean.js';
import { findPicture, onPicture } from '../pictures.js';
import { list, text, whole } from '../reply.js';
import { getSettings } from '../settings.js';
import { cleanLine, findLine } from '../wiki.js';
import { MAX_ENTRANCE } from './arrival.js';
import { cleanEntry, MAX_ENTRIES } from './codex.js';
import { cleanOwnFarewell, MAX_WILL } from './farewell.js';
import { cleanScene, readPastWish } from './past.js';
import { readQuoteWish } from './quotes.js';
import { cleanRealm } from './realm.js';
import { cleanSkip, MAX_TOLD, readSkipWish } from './skip.js';
import { cleanApart, cleanSplit, readSplitWish } from './split.js';
import { createTurns, ORDERS } from './turns.js';
import { cleanWhispers, MAX_WHISPER } from './whisper.js';
import { cleanWrap, MAX_LINE } from './wrap.js';

const LIVE_MS = 400;
const UPDATE_MS = 80;
const BACKGROUND_SIZE = 1280;
const MAX_POST = 8000;
const MAX_TALK = 50;
const MAX_MESSAGES = 60;
const MAX_NEWS = 5;
const VOTE_KINDS = ['path', 'change', 'duel', 'skip', 'past', 'split'];
const BAR_LIMIT = 9999;
const ART_PAGE = /^https:\/\/(safebooru\.donmai\.us|anilist\.co)\/[\w./%-]+$/;

const idOf = name => name.trim().toLowerCase();

// Characters keep their private thoughts, and the words used to find pictures stay with the host.
const shownTracker = tracker => tracker && {
    scene: tracker.scene, goals: tracker.goals, fight: tracker.fight,
    people: tracker.people.map(({ thought, picture, ...person }) => person),
};

export function shareStory({ story, room, key, talk }) {
    // What each friend was told last, so only changes are sent.
    const told = new Map();
    const formatted = new Map();
    const pictures = new Map();
    const watchers = new Set();
    let hearFight = null;
    let background = '';
    let liveTimer = 0;
    let updateTimer = 0;
    let closed = false;

    function tell(id, kind, value) {
        const known = told.get(id);
        const version = JSON.stringify(value);
        if (!known || known.get(kind) === version) return;
        known.set(kind, version);
        room.sendStory({ kind, value }, id);
    }
    const tellAll = (kind, value) => told.forEach((_, id) => tell(id, kind, value));

    function readMessages() {
        const { players } = story;
        return story.messages().map(message => {
            const version = JSON.stringify([message.text, message.name, message.swipe, message.swipes, message.player, story.canAsk()]);
            if (formatted.get(message.id)?.version !== version) {
                const face = message.player ? players.find(player => idOf(player.name) === idOf(message.name))?.id ?? '' : 'card';
                formatted.set(message.id, { version, value: { id: message.id, name: message.name, face, player: message.player, html: message.html(), swipe: message.swipe, swipes: message.swipes, raw: story.canAsk() && message.player ? message.raw : '' } });
            }
            return formatted.get(message.id).value;
        });
    }

    function tellLive() {
        liveTimer = 0;
        if (closed) return;
        const { live } = story.state;
        tellAll('live', live ? story.format(live) : '');
    }

    // The story changes with every word the AI writes, so changes are gathered for a moment.
    const updateSoon = () => { updateTimer ||= setTimeout(update, UPDATE_MS); };

    function update() {
        clearTimeout(updateTimer);
        updateTimer = 0;
        if (closed || !told.size) return;
        const { state, turns, settings } = story;
        const messages = readMessages();
        messages.forEach(message => tellAll(`message ${message.id}`, message));
        tellAll('order', messages.map(message => message.id));
        const { order, phase, ready, posted } = turns.state;
        tellAll('turns', { order, phase, ready, posted });
        tellAll('fighting', state.fighting);
        tellAll('votes', { ...story.votes(), canAsk: story.canAsk(), canDuel: story.canDuel() });
        tellAll('achievements', state.achievements.slice(-MAX_NEWS));
        tellAll('realm', story.realm());
        tellAll('wrap', story.wrap());
        tellAll('skip', { on: story.hasSkip(), view: story.skipping() });
        tellAll('past', { on: story.hasPast(), view: story.past() });
        // Not everyone may see the same, because some picks are secret at first.
        told.forEach((_, id) => tell(id, 'games', { on: story.hasGames(), tables: story.tables(id) }));
        told.forEach((_, id) => tell(id, 'own', story.own(id)));
        told.forEach((_, id) => tellSplit(id));
        tellAll('stats', {
            on: settings.stats, tracking: state.tracking, fightOver: Boolean(state.fightResult),
            tracker: settings.stats ? shownTracker(state.tracker) : null,
        });
        if (settings.stats) state.tracker?.people.forEach(tellPicture);
        tellCodex();
        if (phase === 'writing') {
            clearTimeout(liveTimer);
            tellLive();
        } else {
            liveTimer ||= setTimeout(tellLive, LIVE_MS);
        }
    }

    // Each group only ever gets its own scene.
    function tellSplit(id) {
        const view = story.split(id);
        view?.lines.forEach(line => tell(id, `apart ${line.n}`, line));
        tell(id, 'split', { on: story.hasSplit(), view: view && { ...view, lines: view.lines.map(({ n }) => n) } });
    }

    // Each person in the codex travels alone, so one new fact does not send the whole book again.
    function tellCodex() {
        const book = story.codex().slice(-MAX_ENTRIES);
        book.forEach(entry => tellAll(`person ${idOf(entry.name)}`, entry));
        tellAll('codex', { on: story.hasCodex(), names: book.map(entry => entry.name) });
        const here = new Set((story.state.tracker?.people ?? []).map(person => idOf(person.name)));
        for (const entry of story.fullBook().slice(-MAX_ENTRIES)) {
            if (!here.has(idOf(entry.name))) tellPicture(entry);
            findLine(entry.name, entry.picture).then(line => { if (!closed && line) tellAll(`line ${idOf(entry.name)}`, line); });
        }
    }

    async function tellPicture(person) {
        const id = idOf(person.name);
        if (person.player) return;
        const picture = await findPicture(person.name, person.picture);
        if (closed) return;
        if (!pictures.has(id) || pictures.get(id).from !== picture?.src) {
            const isOpen = ART.test(picture?.src ?? '');
            const src = isOpen ? picture.src : await packPicture(picture?.art || picture?.src);
            if (closed) return;
            pictures.set(id, { from: picture?.src, value: { name: person.name, src, art: isOpen && ART.test(picture.art) ? picture.art : src, artist: picture?.artist ?? '', page: picture?.page ?? '' } });
        }
        tellAll(`picture ${id}`, pictures.get(id).value);
    }

    async function showBackground() {
        const src = getBackground(key);
        background = src ? await packPicture(src, BACKGROUND_SIZE) : '';
        if (!closed) tellAll('background', background);
    }

    async function hear(who, message) {
        if (message?.kind === 'hello') {
            told.set(who.id, new Map());
            tell(who.id, 'background', background);
            talk.messages.slice(-MAX_TALK).forEach(item => room.sendStory({ kind: 'talk', value: item }, who.id));
            update();
        } else if (message?.kind === 'post') {
            const done = await story.post(who.id, cleanWords(message.text, MAX_POST)).catch(() => false);
            room.sendStory({ kind: 'posted', value: { n: message.n, done } }, who.id);
        } else if (message?.kind === 'ready') {
            story.ready(who.id);
        } else if (message?.kind === 'vote') {
            story.vote(who.id, cleanText(message.vote, 20), message.n, message.option);
        } else if (message?.kind === 'callOff') {
            story.callOff(who.id);
        } else if (message?.kind === 'duel') {
            story.challenge(who.id, cleanText(message.foe, 40));
        } else if (message?.kind === 'skip') {
            story.skip(who.id, { ...readSkipWish(message.value), text: cleanWords(message.value?.text, MAX_TOLD) });
        } else if (message?.kind === 'past') {
            story.recall(who.id, readPastWish(message.value));
        } else if (message?.kind === 'quote') {
            story.quote(who.id, readQuoteWish(message.value));
        } else if (message?.kind === 'split') {
            story.part(who.id, readSplitWish(message.value));
        } else if (message?.kind === 'whisper') {
            story.whisper(who.id, cleanText(message.to, 40), cleanWords(message.text, MAX_WHISPER));
        } else if (message?.kind === 'arrive') {
            story.arrive(who.id, cleanWords(message.text, MAX_ENTRANCE));
        } else if (message?.kind === 'diary') {
            story.writeDiary(who.id, cleanText(message.text, MAX_LINE));
        } else if (message?.kind === 'act') {
            story.act(who.id, { do: cleanText(message.value?.do, 20), text: cleanText(message.value?.text, 300) });
        } else if (message?.kind === 'will') {
            story.writeWill(who.id, cleanWords(message.text, MAX_WILL));
        } else if (message?.kind === 'fear') {
            story.answerFear(who.id, message.text);
        } else if (message?.kind === 'play') {
            story.play(who.id, message.value);
        } else if (message?.kind === 'change') {
            const wish = message.value;
            // What the AI wrote can hold parts only the host may see, so friends never change it word by word.
            const known = story.messages().find(item => item.id === wish?.id);
            // A long scene does not fit into what a friend can send, so an edit would cut it off.
            const own = known?.player && known.raw.length < MAX_POST;
            if (wish?.kind !== 'edit' || own) story.change(who.id, { kind: wish?.kind, id: wish?.id, step: wish?.step, text: cleanWords(wish?.text, MAX_POST) });
        } else if (message?.kind === 'talk') {
            talk.add(who.id, cleanText(message.text, MAX_WORDS));
        } else if (message?.kind === 'fight') {
            hearFight?.(who, message.value);
        }
    }

    // Someone who leaves or loses the connection must not keep the others waiting.
    let present = '';
    function checkPlayers() {
        const now = JSON.stringify(story.players.map(player => [player.id, player.away]));
        for (const id of told.keys()) if (!story.players.some(player => player.id === id)) told.delete(id);
        watchers.forEach(watcher => watcher());
        updateSoon();
        if (now === present) return;
        const isFirst = !present;
        present = now;
        if (!isFirst) story.playersChanged();
    }

    // Carries a fight to the friends whose story screen is open. There is one fight at a time.
    const fights = {
        players: () => story.players.filter(player => player.host || told.has(player.id)),
        // Someone in a side game stays there. This only counts when the fight starts.
        isBusy: id => story.isOut(id) || story.isDead(id),
        isDead: id => story.isDead(id),
        send(value, id) { if (!closed) room.sendStory({ kind: 'fight', value }, id); },
        onMessage(listener) {
            hearFight = listener;
            story.setFighting(true);
            return () => {
                if (hearFight !== listener) return;
                hearFight = null;
                if (!closed) story.setFighting(false);
            };
        },
        onPlayers(listener) {
            watchers.add(listener);
            return () => watchers.delete(listener);
        },
    };

    story.subscribe(updateSoon);
    const stops = [
        room.onStory(hear),
        room.subscribe(checkPlayers),
        talk.subscribe(message => told.forEach((_, id) => room.sendStory({ kind: 'talk', value: message }, id))),
        onPicture(updateSoon),
    ];
    showBackground();

    return {
        showBackground, fights,
        close() {
            closed = true;
            clearTimeout(liveTimer);
            clearTimeout(updateTimer);
            stops.forEach(stop => stop?.());
        },
    };
}

const change = value => whole(value, -BAR_LIMIT, BAR_LIMIT, 0);
const texts = (value, count, max) => list(value).slice(0, count).map(item => text(item, max)).filter(Boolean);

function cleanPerson(raw) {
    const word = (key, max = 60) => text(raw?.[key], max);
    return {
        name: word('name', 80), player: raw?.player === true, here: raw?.here !== false,
        title: word('title'), race: word('race'), age: word('age'), affiliation: word('affiliation'),
        bars: list(raw?.bars).slice(0, 5).map(bar => {
            const max = whole(bar?.max, 1, BAR_LIMIT, 100);
            return { name: text(bar?.name, 24), value: whole(bar?.value, 0, max, max), max, change: change(bar?.change) };
        }),
        attributes: list(raw?.attributes).slice(0, 6).map(item => ({ name: text(item?.name, 20), value: whole(item?.value, 0, 100, 0), change: change(item?.change) })),
        skills: list(raw?.skills).slice(0, 8).map(item => ({ name: text(item?.name, 30), level: whole(item?.level, 1, 10, 1), change: change(item?.change) })),
        abilities: list(raw?.abilities).slice(0, 8).map(item => ({ name: text(item?.name, 40), about: text(item?.about, 160), cost: text(item?.cost, 30) })),
        body: word('body'), rest: word('rest'), mood: word('mood'), doing: word('doing', 120), look: word('look', 160),
        effects: texts(raw?.effects, 5, 50), items: texts(raw?.items, 12, 50),
        social: { reputation: text(raw?.social?.reputation, 40), influence: text(raw?.social?.influence, 40), notoriety: text(raw?.social?.notoriety, 40) },
        history: list(raw?.history).slice(0, 14).map(item => ({ what: text(item?.what, 140), when: text(item?.when, 90), place: text(item?.place, 80) })),
        thought: '',
        bonds: list(raw?.bonds).slice(0, 8).map(item => ({ to: text(item?.to, 80), value: whole(item?.value, -100, 100, 0), change: change(item?.change), label: text(item?.label, 30) })),
        picture: null,
    };
}

function cleanTracker(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const part = key => text(raw.scene?.[key], 80);
    return {
        scene: { place: part('place'), date: part('date'), time: part('time'), weather: part('weather'), state: part('state') },
        people: list(raw.people).slice(0, 8).map(cleanPerson).filter(person => person.name),
        goals: texts(raw.goals, 5, 100),
        fight: raw.fight === true,
    };
}

// A friend's copy of the host's story. It has the same functions as the real one, so the same screen can show it.
export function createRemoteStory(room) {
    const { players, youId } = room.state;
    const listeners = new Set();
    let games = { on: false, tables: [] };
    const isOut = id => games.tables.some(table => table.seats.includes(id));
    const isDead = id => Boolean(realm.find(part => part.id === 'farewell')?.value?.fallen.some(({ who }) => who === players.find(player => player.id === id)?.name));
    const turns = createTurns(players, { isOut, isQuiet: isDead });
    const state = { live: '', problem: '', tracker: null, tracking: false, statsProblem: '', fightResult: '', fighting: false, achievements: [] };
    // Folding is each player's own choice. Whether there are stats at all is up to the host.
    const settings = { stats: true, folded: [...getSettings().story.folded], order: 'free', notesOff: [] };
    const known = new Map();
    const pictures = new Map();
    const lines = new Map();
    const entries = new Map();
    let codex = { on: false, names: [] };
    let realm = [];
    let wrap = null;
    let skip = { on: false, view: null };
    let past = { on: false, view: null };
    let split = { on: false, view: null };
    const apart = new Map();
    // Stays null until the host told it.
    let own = null;
    const talk = createTalk(youId);
    talk.send = value => { if (value.trim()) room.sendStory({ kind: 'talk', text: value.trim() }); };
    let order = null;
    let shownStats = '';
    let art = 0;
    let background = '';
    let posting = null;
    let posts = 0;
    // The newest achievement known here. Those from before this friend came are not announced.
    let newest = null;
    let votes = { list: [], decision: '', refused: '', canAsk: false, canDuel: false };

    const emit = () => listeners.forEach(listener => listener());
    const guest = createGuest({ players, people: players, youId, talk }, { send: value => room.sendStory({ kind: 'fight', value }), onChange: emit });
    const ids = value => list(value).slice(0, 10).map(id => cleanText(id, 40)).filter(Boolean);

    const READ = {
        order(value) { order = list(value).filter(Number.isInteger).slice(-MAX_MESSAGES); },
        live(value) { state.live = cleanHTML(value); },
        fighting(value) { state.fighting = value === true; },
        votes(value) {
            votes = {
                canAsk: value?.canAsk === true, canDuel: value?.canDuel === true, decision: text(value?.decision, 140), refused: text(value?.refused, 220),
                list: list(value?.list).slice(0, 3).map(vote => ({
                    n: whole(vote?.n, 1, 99999, 0), kind: VOTE_KINDS.includes(vote?.kind) ? vote.kind : 'change', title: text(vote?.title, 200), about: cleanText(vote?.about, 1500), by: cleanText(vote?.by, 40),
                    options: list(vote?.options).slice(0, 6).map(option => ({ id: cleanText(option?.id, 20), text: text(option?.text, 140) })),
                    voters: ids(vote?.voters),
                    votes: Object.fromEntries(Object.entries(vote?.votes ?? {}).slice(0, 10).map(([id, option]) => [cleanText(id, 40), cleanText(option, 20)])),
                })),
            };
        },
        achievements(value) {
            const given = list(value).slice(-MAX_NEWS).map(item => ({ n: whole(item?.n, 1, 9999, 0), name: text(item?.name, 60), about: text(item?.about, 200) })).filter(item => item.n && item.name);
            if (newest !== null) state.achievements.push(...given.filter(item => item.n > newest));
            newest = Math.max(newest ?? 0, ...given.map(item => item.n));
        },
        turns(value) {
            Object.assign(turns.state, {
                order: ORDERS.some(([id]) => id === value?.order) ? value.order : 'free',
                phase: value?.phase === 'replying' ? 'replying' : 'writing', ready: ids(value?.ready), posted: ids(value?.posted),
            });
            settings.order = turns.state.order;
        },
        stats(value) {
            settings.stats = value?.on === true;
            state.tracking = value?.tracking === true;
            state.fightResult = value?.fightOver === true ? 'over' : '';
            // The same stats stay the same object, so the screen does not show them as new.
            const version = JSON.stringify(value?.tracker ?? null);
            if (version !== shownStats) state.tracker = cleanTracker(value?.tracker);
            shownStats = version;
        },
        games(value) { games = { on: value?.on === true, tables: readTables(value?.tables) }; },
        codex(value) { codex = { on: value?.on === true, names: list(value?.names).slice(0, MAX_ENTRIES).map(name => idOf(text(name, 80))) }; },
        realm(value) { realm = cleanRealm(value); },
        wrap(value) { wrap = cleanWrap(value); },
        skip(value) { skip = { on: value?.on === true, view: cleanSkip(value?.view) }; },
        past(value) { past = { on: value?.on === true, view: cleanScene(value?.view) }; },
        split(value) { split = { on: value?.on === true, view: cleanSplit(value?.view) }; },
        own(value) { own = { asksEntrance: value?.asksEntrance === true, whispers: cleanWhispers(value?.whispers), asksFear: value?.asksFear === true, scares: whole(value?.scares, 0, 99999, 0), ...cleanOwnFarewell(value) }; },
        background(value) { background = cleanPicture(value); },
        talk(value) { talk.add(cleanText(value?.playerId, 40), cleanText(value?.text, MAX_WORDS)); },
        posted(value) {
            if (posting?.n !== value?.n) return;
            posting.resolve(value.done === true);
            posting = null;
        },
    };

    function readMessage(value) {
        if (!Number.isInteger(value?.id)) return;
        const html = cleanHTML(value.html);
        known.set(value.id, { id: value.id, name: cleanText(value.name, 200) || 'Unknown', face: cleanText(value.face, 40), player: value.player === true, html, raw: cleanText(value.raw, MAX_POST), swipe: whole(value.swipe, 0, 999, 0), swipes: whole(value.swipes, 1, 1000, 1) });
    }

    function readPicture(value) {
        const src = cleanArt(value?.src);
        const page = typeof value?.page === 'string' && ART_PAGE.test(value.page) ? value.page : '';
        art += 1;
        pictures.set(idOf(cleanText(value?.name, 80)), src ? { src, art: cleanArt(value.art) || src, artist: cleanText(value.artist, 80), page } : null);
    }

    function readApart(value) {
        const line = cleanApart(value);
        apart.set(line.n, line);
    }

    function readEntry(value) {
        const entry = cleanEntry(value);
        if (entry) entries.set(idOf(entry.name), entry);
    }

    const stops = [
        room.onStory(message => {
            const kind = cleanText(message?.kind, 200);
            // The fight has its own screen, and tells through "onChange" when the story has to show something else.
            if (kind === 'fight') {
                guest.hear(message.value);
                return;
            }
            if (kind.startsWith('message ')) readMessage(message.value);
            else if (kind.startsWith('picture ')) readPicture(message.value);
            else if (kind.startsWith('person ')) readEntry(message.value);
            else if (kind.startsWith('line ')) lines.set(kind.slice(5), cleanLine(message.value));
            else if (kind.startsWith('apart ')) readApart(message.value);
            else if (Object.hasOwn(READ, kind)) READ[kind](message.value);
            else return;
            emit();
        }),
        room.subscribe(({ ended }) => {
            if (ended) {
                posting?.resolve(false);
                posting = null;
                guest.close();
            }
            emit();
        }),
    ];
    room.sendStory({ kind: 'hello' });

    const faceOf = face => (face === 'card' ? room.state.card?.avatar : players.find(player => player.id === face)?.avatar) ?? '';

    return {
        players, youId, state, turns, settings, talk,
        notes: () => [],
        background: () => background,
        pictureOf: name => pictures.get(idOf(name)) ?? null,
        lineOf: name => lines.get(idOf(name)) ?? null,
        hasCodex: () => codex.on,
        codex: () => codex.names.map(name => entries.get(name)).filter(Boolean),
        realm: () => realm,
        isDead,
        writeWill: (id, letter) => room.sendStory({ kind: 'will', text: letter }),
        act: (id, value) => room.sendStory({ kind: 'act', value }),
        own: () => own,
        answerFear: (id, fear) => room.sendStory({ kind: 'fear', text: fear }),
        wrap: () => wrap,
        canWrap: () => false,
        writeDiary: (id, line) => room.sendStory({ kind: 'diary', text: line }),
        // Changes whenever a picture arrives.
        artVersion: () => art,
        isLoaded: () => order !== null,
        messages: () => (order ?? []).map(id => known.get(id)).filter(Boolean).map(({ face, html, ...message }) => ({
            ...message, text: html, avatar: faceOf(face), html: () => html,
        })),
        subscribe(listener) {
            listeners.add(listener);
            listener();
        },
        // Resolves once the host has added the message, so nothing typed is lost when it was not this player's turn.
        post(id, value) {
            if (posting || !value.trim() || !turns.canPost(youId)) return Promise.resolve(false);
            return new Promise(resolve => {
                posting = { n: ++posts, resolve };
                room.sendStory({ kind: 'post', n: posts, text: value.trim() });
            });
        },
        ready: () => room.sendStory({ kind: 'ready' }),
        votes: () => votes,
        canAsk: () => votes.canAsk,
        vote: (id, vote, n, option) => room.sendStory({ kind: 'vote', vote, n, option }),
        callOff: () => room.sendStory({ kind: 'callOff' }),
        hasSkip: () => skip.on,
        skipping: () => skip.view,
        skip: (id, value) => room.sendStory({ kind: 'skip', value }),
        hasPast: () => past.on,
        past: () => past.view,
        recall: (id, value) => room.sendStory({ kind: 'past', value }),
        quote: (id, value) => room.sendStory({ kind: 'quote', value }),
        hasSplit: () => split.on,
        split: () => split.view && { ...split.view, lines: split.view.lines.map(n => apart.get(n)).filter(Boolean) },
        part: (id, value) => room.sendStory({ kind: 'split', value }),
        whisper: (id, to, value) => room.sendStory({ kind: 'whisper', to, text: value }),
        arrive: (id, value) => room.sendStory({ kind: 'arrive', text: value }),
        canDuel: () => votes.canDuel,
        challenge: (id, foe) => room.sendStory({ kind: 'duel', foe }),
        hasGames: () => games.on,
        tables: () => games.tables,
        isOut,
        play: (id, value) => room.sendStory({ kind: 'play', value }),
        change: (id, value) => room.sendStory({ kind: 'change', value }),
        fight: guest,
        // The live text was already formatted by the host.
        format: value => value,
        canTrack: () => false,
        save(changes) {
            if (changes.folded) settings.folded = changes.folded;
            emit();
        },
        close() {
            stops.forEach(stop => stop?.());
            guest.close();
            listeners.clear();
        },
    };
}
