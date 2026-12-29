// The waiting room. The host's copy is the real one: friends send what they want to do and get the result back.
import { fullPicture } from './host.js';
import { isOn, packIdeas, readIdeas } from './ideas.js';
import { cleanPicture, cleanText, cleanWords, packPicture } from './net/clean.js';
import { hostRoom, joinRoom } from './net/connect.js';
import { answerFear } from './story/phobia.js';
import { getRoll, readRoll, rollAgain, rollFor, triesLeft } from './tiers.js';

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const HOST_ID = 'host';
const CARD_ID = 'card';
const MAX_CHAT = 100;
const GOODBYE_MS = 800;
const MAX_HELD = 200;
export const MAX_SEATS = 5;
export const MAX_SAY = 1000;
// Goes up when friends need the new version to see everything.
const VERSION = 2;

function createCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const letters = [...bytes].map(byte => CODE_LETTERS[byte % CODE_LETTERS.length]).join('');
    return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

function createListeners(state) {
    const listeners = new Set();
    return {
        emit: () => listeners.forEach(listener => listener(state)),
        subscribe(listener) {
            listeners.add(listener);
            listener(state);
            return () => listeners.delete(listener);
        },
        clear: () => listeners.clear(),
    };
}

// Passes on what belongs to the story. Anything that arrives before the story screen is there waits for it.
function createStoryLine() {
    let listener = null;
    let held = [];
    return {
        hear(...message) {
            if (listener) listener(...message);
            else if (held.length < MAX_HELD) held.push(message);
        },
        listen(next) {
            listener = next;
            const early = held;
            held = [];
            early.forEach(message => next(...message));
            return () => { if (listener === next) listener = null; };
        },
    };
}

// "state.players" always stays the same list, because the story keeps using it.
export function createRoom(persona) {
    const state = {
        isHost: true,
        code: createCode(),
        // "closed" until the host invites someone, so playing alone never contacts anything.
        door: 'closed',
        locked: false,
        started: false,
        youId: HOST_ID,
        players: [{ id: HOST_ID, name: persona.name, avatar: persona.avatar, description: persona.description ?? '', host: true, status: 'idle', away: false }],
        requests: [],
        card: null,
        chat: [],
        ended: '',
    };
    const { emit, subscribe, clear } = createListeners(state);
    const links = new Map();
    const faces = new Map();
    const line = createStoryLine();
    let server = null;
    let closed = false;
    let cardTurn = 0;
    let faceTurn = 0;

    const player = id => state.players.find(item => item.id === id);
    const seated = () => state.players.filter(item => !item.host).map(item => links.get(item.id)).filter(Boolean);

    const rollOf = ({ name }) => (state.card ? getRoll(name, state.card.key) : null);
    // Whoever joins after the start had no chance to roll, so it is done for them.
    function showRolls() {
        state.players.forEach(item => { item.roll = state.started && state.card ? rollFor(item.name, state.card.key) : rollOf(item); });
    }
    showRolls();

    function roll(who) {
        if (!who || !state.card || !isOn('tiers') || !triesLeft(rollOf(who))) return;
        note(`${who.name} rolled ${rollAgain(who.name, state.card.key).tier} tier.`);
        update();
    }

    // What the answer was stays with the host's AI. The others only see that there is one.
    function setFear(who, fear) {
        if (!who || !isOn('phobias')) return;
        answerFear(who, fear);
        update();
    }

    function update() {
        if (closed) return;
        showRolls();
        emit();
        const room = {
            locked: state.locked,
            started: state.started,
            players: state.players.map(({ id, name, host, status, away, roll: rolled, answered }) => ({ id, name, host: Boolean(host), status, away, roll: rolled, answered: Boolean(answered) })),
            card: state.card && { name: state.card.name, blurb: state.card.blurb },
            ideas: packIdeas(),
            chat: state.chat,
        };
        seated().forEach(link => link.send({ type: 'room', room }));
    }

    function setFace(id, avatar) {
        faces.set(id, avatar);
        seated().forEach(link => link.send({ type: 'face', id, avatar }));
    }

    async function showHost() {
        const turn = ++faceTurn;
        const avatar = await packPicture(fullPicture(player(HOST_ID).avatar));
        if (!closed && turn === faceTurn) setFace(HOST_ID, avatar);
    }

    // Stats, rolls and phobias go by name, so nobody changes theirs once the story runs.
    function setPersona(who, { name, avatar, description }) {
        if (!who || state.started) return;
        if (name !== who.name) {
            note(`${who.name} is now ${name}.`);
            delete who.fear;
            who.answered = false;
        }
        Object.assign(who, { name, avatar, description });
        update();
        if (!who.host) setFace(who.id, avatar);
        else if (server) showHost();
    }

    function note(text) {
        state.chat.push({ playerId: '', name: '', text });
        state.chat.splice(0, state.chat.length - MAX_CHAT);
    }

    function addChat(who, value) {
        const text = cleanText(value, MAX_SAY);
        if (!who || !text) return;
        state.chat.push({ playerId: who.id, name: who.name, text });
        state.chat.splice(0, state.chat.length - MAX_CHAT);
        update();
    }

    function toggle(who) {
        if (!who) return;
        who.status = who.status === 'ready' ? 'idle' : 'ready';
        update();
    }

    function sendAway(id, reason) {
        const link = links.get(id);
        links.delete(id);
        link?.send({ type: 'no', reason });
        setTimeout(() => link?.close(), GOODBYE_MS);
    }

    function forget(id) {
        const gone = player(id);
        links.delete(id);
        faces.delete(id);
        state.requests = state.requests.filter(item => item.id !== id);
        if (gone) {
            state.players.splice(state.players.indexOf(gone), 1);
            note(`${gone.name} left.`);
        }
        update();
    }

    // Stats are kept by name, so two players can never share one, or have that of the card.
    function freeName(wanted, self = null) {
        const taken = new Set([...state.players, ...state.requests, ...(state.card ? [state.card] : [])].filter(item => item !== self).map(item => item.name.toLowerCase()));
        let name = wanted;
        for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wanted} (${n})`;
        return name;
    }

    const readPersona = (message, self) => ({
        name: freeName(cleanWords(message.name, 60) || 'Player', self),
        avatar: cleanPicture(message.avatar),
        description: cleanWords(message.description, 6000),
    });

    function hear(link, message) {
        if (!links.has(link.id) || !message) return;
        const who = player(link.id);
        if (who) {
            if (message.type === 'ready') toggle(who);
            else if (message.type === 'roll') roll(who);
            else if (message.type === 'fear') setFear(who, message.fear);
            else if (message.type === 'persona') setPersona(who, readPersona(message, who));
            else if (message.type === 'say') addChat(who, message.text);
            else if (message.type === 'story' && state.started) line.hear(who, message.value);
            return;
        }
        if (message.type !== 'knock' || state.requests.some(item => item.id === link.id)) return;
        if (state.locked) return sendAway(link.id, 'The host has locked this room.');
        if (state.players.length >= MAX_SEATS) return sendAway(link.id, 'This room is full.');
        state.requests.push({ id: link.id, ...readPersona(message), isOld: !(message.version >= VERSION) });
        emit();
    }

    return {
        state, subscribe,
        async invite() {
            if (state.door !== 'closed') return;
            state.door = 'opening';
            emit();
            try {
                const opened = await hostRoom(state.code, {
                    onLink(link) {
                        links.set(link.id, link);
                        link.onMessage(message => hear(link, message));
                        link.onState(({ away, closed: gone }) => {
                            if (closed || !links.has(link.id)) return;
                            if (gone) return forget(link.id);
                            const who = player(link.id);
                            if (!who || who.away === away) return;
                            who.away = away;
                            update();
                        });
                    },
                    onState(open) {
                        if (closed) return;
                        state.door = open ? 'open' : 'opening';
                        emit();
                    },
                });
                if (closed) return opened.close();
                server = opened;
                await showHost();
            } catch (error) {
                state.door = 'closed';
                emit();
                throw error;
            }
        },
        answer(id, welcome) {
            const request = state.requests.find(item => item.id === id);
            if (!request) return;
            if (welcome && state.players.length >= MAX_SEATS) return;
            state.requests = state.requests.filter(item => item !== request);
            if (!welcome) {
                sendAway(id, 'The host declined your request.');
                emit();
                return;
            }
            const link = links.get(id);
            faces.forEach((avatar, face) => link.send({ type: 'face', id: face, avatar }));
            state.players.push({ ...request, status: 'idle', away: link.state().away });
            setFace(id, request.avatar);
            note(`${request.name} joined.`);
            if (request.isOld) note(`${request.name} has an older version of The Reading Room, so buttons like Reroll can be missing for them until they update.`);
            link.send({ type: 'welcome', youId: id });
            update();
        },
        kick(id) {
            const who = player(id);
            if (!who || who.host) return;
            state.players.splice(state.players.indexOf(who), 1);
            faces.delete(id);
            sendAway(id, 'The host removed you from the room.');
            note(`${who.name} was removed.`);
            update();
        },
        setLocked(locked) {
            state.locked = locked;
            update();
        },
        toggleReady: () => toggle(player(HOST_ID)),
        roll: () => roll(player(HOST_ID)),
        setFear: fear => setFear(player(HOST_ID), fear),
        // The app itself uses the host's name, so it cannot get a number behind it like that of a friend.
        isTaken: name => freeName(name, player(HOST_ID)) !== name,
        setPersona: next => setPersona(player(HOST_ID), next),
        // Tells friends which ideas are on now.
        tellIdeas: update,
        readyCheck() {
            state.players.forEach(item => { item.status = item.host ? 'ready' : 'idle'; });
            note('Ready check. Is everyone ready?');
            update();
        },
        async setCard(card) {
            const turn = ++cardTurn;
            state.card = card;
            state.players.forEach(item => { item.status = 'idle'; });
            // The old picture goes first, so it never shows under the new name.
            setFace(CARD_ID, '');
            update();
            const avatar = await packPicture(fullPicture(card.avatar));
            if (!closed && turn === cardTurn) setFace(CARD_ID, avatar);
        },
        say: text => addChat(player(HOST_ID), text),
        begin() {
            state.started = true;
            update();
        },
        onStory: line.listen,
        // Goes to one player, or to every friend in the room.
        sendStory(value, id = '') {
            const targets = id ? [player(id) && links.get(id)].filter(Boolean) : seated();
            targets.forEach(link => link.send({ type: 'story', value }));
        },
        // Someone playing alone has nobody to wait for.
        startBlocker() {
            if (!state.card) return 'Choose a character card first';
            const unrolled = isOn('tiers') ? state.players.filter(item => !rollOf(item)) : [];
            if (unrolled.length) return state.players.length === 1 ? 'Roll your stats first' : `Waiting for ${unrolled.map(item => item.name).join(', ')} to roll their stats`;
            const silent = isOn('phobias') ? state.players.filter(item => !item.answered) : [];
            if (silent.length) return state.players.length === 1 ? 'Answer whether you have a phobia first' : `Waiting for ${silent.map(item => item.name).join(', ')} to answer about a phobia`;
            if (state.players.length === 1) return '';
            const waiting = state.players.filter(item => item.status !== 'ready');
            return waiting.length ? `Waiting for ${waiting.map(item => item.name).join(', ')}` : '';
        },
        close() {
            if (closed) return;
            closed = true;
            clear();
            server?.close();
        },
    };
}

// Joins a friend's room. Resolves once the host lets this player in. "onFound" runs when the room was found and the host is asked.
export async function enterRoom(code, persona, { signal, onFound = () => {} }) {
    const avatar = await packPicture(fullPicture(persona.avatar));
    signal.throwIfAborted();
    const link = await joinRoom(code, { signal });
    if (signal.aborted) {
        link.close();
        throw signal.reason;
    }

    const state = { isHost: false, code: code.toUpperCase(), door: 'open', locked: false, started: false, youId: '', players: [], requests: [], card: null, ideas: [], chat: [], ended: '', hostAway: false };
    const { emit, subscribe, clear } = createListeners(state);
    const faces = new Map();
    const line = createStoryLine();
    let left = false;

    const room = {
        state, subscribe,
        toggleReady: () => link.send({ type: 'ready' }),
        roll: () => link.send({ type: 'roll' }),
        setFear: fear => link.send({ type: 'fear', fear }),
        isTaken: () => false,
        async setPersona({ name, avatar, description }) {
            link.send({ type: 'persona', name, avatar: await packPicture(fullPicture(avatar)), description });
        },
        say: text => link.send({ type: 'say', text }),
        onStory: line.listen,
        sendStory: value => link.send({ type: 'story', value }),
        startBlocker: () => 'The host starts the session',
        close() {
            left = true;
            clear();
            link.close();
        },
    };

    function dress() {
        state.players.forEach(item => { item.avatar = faces.get(item.id) ?? ''; });
        if (state.card) state.card.avatar = faces.get(CARD_ID) ?? '';
    }

    function readRoom(value) {
        state.locked = Boolean(value?.locked);
        state.started = Boolean(value?.started);
        const players = (Array.isArray(value?.players) ? value.players : []).slice(0, MAX_SEATS).map(item => ({
            id: cleanText(item?.id, 40),
            name: cleanText(item?.name, 80) || 'Player',
            host: Boolean(item?.host),
            status: item?.status === 'ready' ? 'ready' : 'idle',
            away: Boolean(item?.away),
            roll: readRoll(item?.roll),
            answered: item?.answered === true,
        }));
        state.players.splice(0, state.players.length, ...players);
        state.card = value?.card ? { name: cleanText(value.card.name, 200), blurb: cleanText(value.card.blurb, 140) } : null;
        state.ideas = readIdeas(value?.ideas);
        state.chat = (Array.isArray(value?.chat) ? value.chat : []).slice(-MAX_CHAT).map(item => ({
            playerId: cleanText(item?.playerId, 40), name: cleanText(item?.name, 80), text: cleanText(item?.text, MAX_SAY),
        }));
    }

    return new Promise((resolve, reject) => {
        const cancel = () => {
            link.close();
            reject(signal.reason);
        };
        signal.addEventListener('abort', cancel, { once: true });

        function end(reason) {
            if (state.ended || left) return;
            state.ended = reason;
            signal.removeEventListener('abort', cancel);
            reject(new Error(reason));
            emit();
        }

        link.onMessage(message => {
            if (message?.type === 'no') {
                end(cleanText(message.reason, 200) || 'The host closed the room.');
                link.close();
            } else if (message?.type === 'face') {
                faces.set(cleanText(message.id, 40), cleanPicture(message.avatar));
                dress();
                emit();
            } else if (message?.type === 'story') {
                line.hear(message.value);
            } else if (message?.type === 'welcome') {
                state.youId = cleanText(message.youId, 40);
            } else if (message?.type === 'room') {
                readRoom(message.room);
                dress();
                if (!state.players.some(item => item.id === state.youId)) return;
                signal.removeEventListener('abort', cancel);
                resolve(room);
                emit();
            }
        });
        link.onState(({ away, closed }) => {
            state.hostAway = away;
            if (closed) end('The host closed the room.');
            else emit();
        });

        onFound();
        link.send({ type: 'knock', version: VERSION, name: persona.name, avatar, description: persona.description });
    });
}
