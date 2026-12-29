import { button, countLeft, dialog, el, icon, portrait } from './dom.js';
import { openRoll, playRoll, rollBadge } from './dice.js';
import { askKick, copyCode, openInvite, requestRows } from './door.js';
import { fullPicture, getCards, getPersona, getPersonaDescription, getPersonas, inApp, keepPersona, readPersonaKey, setPersona } from './host.js';
import { isOn } from './ideas.js';
import { createOptions } from './options.js';
import { createRoom, enterRoom, MAX_SAY, MAX_SEATS } from './room.js';
import { askFear, fearBadge } from './story/phobia-ui.js';
import { openSampleStory } from './story/sample-chat.js';
import { openChatStory, openRemoteStory, prepareChat } from './story/start.js';
import { openIdeas, tagList } from './tags.js';

const ITEMS_PER_PAGE = 20;
const STATUS = {
    idle: ['fa-clock', 'Idle'],
    ready: ['fa-circle-check', 'Ready'],
    away: ['fa-plug-circle-xmark', 'Reconnecting...'],
};

function panel(className, iconName, title, subtitle, ...children) {
    const heading = el('div', 'rr-heading', icon(iconName), el('div', '', el('h2', '', title), el('p', '', subtitle)));
    return el('section', `rr-panel ${className}`, heading, ...children);
}

// "rolls" is empty while the stat roll is off, and "onFear" while phobias are.
function seat(player, { youId, onKick, rolls, onFear, onPersona }) {
    const status = player.away ? 'away' : player.status;
    const [statusIcon, statusText] = STATUS[status];
    const node = el('article', `rr-seat rr-${status}`,
        portrait('rr-portrait', player.name, fullPicture(player.avatar)),
        el('div', 'rr-plate',
            el('div', 'rr-who',
                el('strong', '', player.name),
                el('em', '', player.id === youId ? 'You' : player.host ? 'Host' : 'Player'),
                el('span', 'rr-status', icon(statusIcon), statusText)),
            ...(rolls ? rollBadge(player, { isYou: player.id === youId, ...rolls }) : []),
            ...(onFear ? [fearBadge(player, { isYou: player.id === youId, onAsk: () => onFear(player) })] : [])),
    );
    if (player.id === youId) node.append(button('rr-persona', 'fa-user-pen', 'Persona', onPersona));
    if (player.host) {
        const crown = icon('fa-crown');
        crown.classList.add('rr-crown');
        node.prepend(crown);
    } else if (onKick) {
        node.append(button('rr-icon rr-kick', 'fa-user-xmark', `Remove ${player.name}`, () => onKick(player)));
    }
    return node;
}

// Phones show all open seats as one line.
function openLine(count, onInvite) {
    const seats = `${count} open seat${count === 1 ? '' : 's'}`;
    const line = button('rr-open-line', onInvite ? 'fa-user-plus' : 'fa-chair', onInvite ? `Invite a friend (${seats})` : seats, onInvite ?? (() => {}));
    line.disabled = !onInvite;
    return line;
}

function createRoot(label) {
    const root = el('dialog');
    root.id = 'reading_room';
    root.setAttribute('aria-label', label);
    // Keeps SillyTavern's global hotkeys from firing while someone types here.
    root.addEventListener('keydown', event => event.stopPropagation());
    return root;
}

// "extra" goes above the search box.
function openPicker(root, { title, about, items, what, extra = [] }, onPick) {
    const picker = el('dialog', 'rr-picker');
    const search = el('input');
    search.type = 'search';
    search.placeholder = `Search your ${what}`;
    search.setAttribute('aria-label', `Search your ${what}`);
    const list = el('div', 'rr-cards');
    let page = 0;
    const turn = step => {
        page += step;
        draw();
        picker.scrollTop = 0;
    };
    const back = button('rr-icon', 'fa-chevron-left', 'Previous page', () => turn(-1));
    const next = button('rr-icon', 'fa-chevron-right', 'Next page', () => turn(1));
    const count = el('span');
    count.setAttribute('role', 'status');
    const pages = el('div', 'rr-pages', back, count, next);

    const draw = () => {
        const query = search.value.trim().toLowerCase();
        const matches = items.filter(item => item.name.toLowerCase().includes(query));
        const total = Math.ceil(matches.length / ITEMS_PER_PAGE);
        pages.hidden = total < 2;
        back.disabled = page === 0;
        next.disabled = page >= total - 1;
        count.textContent = `Page ${page + 1} of ${total} (${matches.length} ${what})`;
        list.replaceChildren(...matches.slice(page * ITEMS_PER_PAGE, (page + 1) * ITEMS_PER_PAGE).map(item => {
            const node = el('button', 'rr-card', portrait('rr-card-art', item.name, item.avatar), el('span', '', item.name));
            node.type = 'button';
            node.addEventListener('click', () => {
                onPick(item);
                picker.close();
            });
            return node;
        }));
        if (!matches.length) list.append(el('p', '', `No ${what} found.`));
    };

    search.addEventListener('input', () => {
        page = 0;
        draw();
    });
    picker.addEventListener('close', () => picker.remove());
    picker.append(
        el('div', 'rr-picker-top', el('h2', '', title), button('rr-icon', 'fa-xmark', 'Close', () => picker.close())),
        el('p', '', about),
        ...extra, search, list, pages,
    );
    root.append(picker);
    draw();
    picker.showModal();
}

function openCardPicker(root, onPick) {
    const blurb = el('input');
    blurb.maxLength = 140;
    blurb.placeholder = 'Optional blurb for the room';
    blurb.setAttribute('aria-label', 'Optional blurb for the room');
    openPicker(root, {
        title: 'Choose a character card',
        about: 'Only you can see this list. The room sees the picture, name and blurb of the card you pick.',
        items: getCards(), what: 'cards', extra: [blurb],
    }, card => onPick({ ...card, blurb: blurb.value.trim() }));
}

function openStartChoice(root, onPick) {
    const box = el('dialog', 'rr-picker');
    const pick = fresh => {
        box.close();
        onPick(fresh);
    };
    box.append(
        el('div', 'rr-picker-top', el('h2', '', 'Start the roleplay'), button('rr-icon', 'fa-xmark', 'Close', () => box.close())),
        el('div', 'rs-choices',
            button('rr-button rr-primary', 'fa-feather', 'Start a new chat', () => pick(true)),
            button('rr-button', 'fa-book-open', 'Continue the last chat', () => pick(false))),
    );
    box.addEventListener('close', () => box.remove());
    root.append(box);
    box.showModal();
}

// Asks for a friend's code and waits until the host lets this player in.
export function openJoin() {
    if (document.getElementById('reading_room')) return;
    const root = createRoot('Join a room');
    const persona = { ...getPersona(), description: getPersonaDescription() };
    let attempt = null;

    const code = el('input', 'rr-code-input');
    code.placeholder = 'XXXX-XXXX';
    code.maxLength = 12;
    code.autocomplete = 'off';
    code.spellcheck = false;
    code.setAttribute('aria-label', 'Room code');
    const notice = el('p', 'rr-notice');
    notice.setAttribute('role', 'status');
    const go = button('rr-button rr-primary', 'fa-door-open', 'Join', () => {});
    go.type = 'submit';
    const form = el('form', 'rr-join-form', code, go);

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const plain = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (plain.length !== 8) {
            notice.textContent = 'A room code has 8 letters and numbers.';
            return;
        }
        const mine = new AbortController();
        attempt = mine;
        go.disabled = true;
        code.disabled = true;
        notice.textContent = 'Looking for the room...';
        try {
            const room = await enterRoom(`${plain.slice(0, 4)}-${plain.slice(4)}`, persona, {
                signal: mine.signal,
                onFound: () => { notice.textContent = 'Room found. Waiting for the host to let you in...'; },
            });
            if (mine.signal.aborted) return room.close();
            attempt = null;
            root.close();
            root.remove();
            if (room.state.started) openRemoteStory(room);
            else showRoom(room);
        } catch (error) {
            if (mine.signal.aborted) return;
            notice.textContent = error.message || 'The room could not be joined.';
            go.disabled = false;
            code.disabled = false;
        }
    });
    root.addEventListener('close', event => {
        if (event.target !== root) return;
        attempt?.abort();
        root.remove();
    });

    root.append(el('div', 'rr-shell rr-join',
        panel('rr-join-panel', 'fa-door-open', 'Join a room', 'Enter the code your friend sent you.',
            el('div', 'rr-join-you', portrait('rr-join-face', persona.name, fullPicture(persona.avatar)),
                el('p', '', 'You join as ', el('strong', '', persona.name), '. The host sees this name, your picture and your persona description.')),
            form, notice,
            button('rr-button', 'fa-arrow-left', 'Cancel', () => root.close()))));
    document.body.append(root);
    root.showModal();
    code.focus();
}

export function openRoom() {
    if (document.getElementById('reading_room')) return;
    showRoom(createRoom({ ...getPersona(), description: getPersonaDescription() }));
}

function showRoom(room) {
    const { isHost } = room.state;
    const closing = new AbortController();
    const root = createRoot('The Reading Room');
    root.classList.toggle('rr-guest', !isHost);

    const notice = el('p', 'rr-notice');
    notice.setAttribute('role', 'status');
    const notify = text => { notice.textContent = text; };

    const invite = () => openInvite(root, room);

    const lock = button('rr-code', 'fa-lock-open', 'Lock room', () => room.setLocked(!room.state.locked));
    const joinOther = button('rr-code', 'fa-door-open', 'Join a friend\'s room', () => {
        leave();
        openJoin();
    });
    const header = el('header', 'rr-header',
        icon('fa-book-open'), el('h1', '', 'The Reading Room'),
        button('rr-code', 'fa-copy', `Room ${room.state.code}`, isHost ? invite : async () => notify(await copyCode(room))),
        ...(isHost ? [lock, joinOther] : []),
        button('rr-icon', 'fa-right-from-bracket', 'Leave room', () => root.close()),
    );

    const requests = el('div', 'rr-requests');
    requests.setAttribute('aria-live', 'polite');
    const seats = el('div', 'rr-seats');
    const waiting = panel('rr-waiting', 'fa-users', 'Waiting Room', '', requests, seats);
    const waitingText = waiting.querySelector('p');
    const cardView = el('div', 'rr-session-card');
    const messages = el('div', 'rr-messages');
    messages.setAttribute('aria-live', 'polite');

    const input = el('input');
    input.maxLength = MAX_SAY;
    input.placeholder = 'Type a message...';
    input.setAttribute('aria-label', 'Room chat message');
    const send = button('rr-icon rr-send', 'fa-paper-plane', 'Send', () => {});
    send.type = 'submit';
    const form = el('form', 'rr-form', input, send);
    send.before(countLeft(input));
    form.addEventListener('submit', event => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        room.say(text);
        input.value = '';
    });

    const ready = button('rr-button', 'fa-circle-check', 'Ready', () => {
        notify('');
        room.toggleReady();
    });
    const check = button('rr-button', 'fa-bell', 'Ready check', () => {
        notify('');
        room.readyCheck();
    });
    const start = button('rr-button rr-primary', 'fa-play', 'Start session', () => {
        if (inApp()) {
            openStartChoice(root, fresh => startStory(fresh));
            return;
        }
        leave();
        openSampleStory();
    });

    let forget = () => {};
    // Takes this screen away but keeps the room, because the roleplay goes on with it.
    const moveOn = () => {
        forget();
        closing.abort();
        root.remove();
    };
    const leave = () => {
        room.close();
        moveOn();
    };
    async function startStory(fresh) {
        start.disabled = true;
        notify('Opening the chat...');
        try {
            // Everyone sees this persona in the waiting room and its roll belongs to it, so the chat uses it too.
            const personaKey = await readPersonaKey();
            await prepareChat(room.state.card.key, { fresh });
            await keepPersona(personaKey);
            if (closing.signal.aborted) return;
            moveOn();
            openChatStory(room);
        } catch (error) {
            notify(error.message || 'The chat could not be opened.');
            start.disabled = false;
        }
    }

    const options = isHost ? createOptions({ getCard: () => room.state.card, notify, signal: closing.signal, onIdeas: room.tellIdeas }) : null;
    const ideasView = el('div', 'rr-ideas');

    root.append(el('div', 'rr-shell',
        header,
        el('main', 'rr-main',
            waiting,
            ...(isHost ? [panel('rr-controls', 'fa-gear', 'Host Controls', 'The room uses your current setup.', ...options.nodes)] : []),
            panel('rr-character', 'fa-address-card', 'Session Character', isHost ? 'Choose the character card for this session.' : 'The host chooses the character card.', cardView, ...(isHost ? [] : [ideasView])),
            panel('rr-chat', 'fa-comment-dots', 'Room Chat', 'Chat between players.', messages, form),
        ),
        el('footer', 'rr-footer', notice, ready, ...(isHost ? [check, start] : [])),
    ));

    const choose = () => openCardPicker(root, card => {
        room.setCard(card);
        options.refresh();
        notify(room.state.players.length > 1 ? 'Card changed, so everyone needs to ready up again.' : '');
    });
    const onPersona = () => openPicker(root, {
        title: 'Choose your persona',
        about: 'Only you can see this list. This also changes your persona in the app. The host gets its description, the others only see the name and picture.',
        items: getPersonas(), what: 'personas',
    }, async persona => {
        if (room.isTaken(persona.name)) return notify('Someone in this room already has that name.');
        notify('Changing your persona...');
        try {
            await setPersona(persona.key);
            if (closing.signal.aborted) return;
            await room.setPersona(persona);
            notify('');
        } catch (error) {
            notify(error.message || 'Your persona could not be changed.');
        }
    });
    // Redraws a part only when it changed, so pictures do not flicker and buttons keep their focus.
    const drawn = new Map();
    function draw(node, value, create) {
        const key = JSON.stringify(value);
        if (drawn.get(node) === key) return;
        drawn.set(node, key);
        node.replaceChildren(...create());
    }

    const rolls = {
        onRoll: () => {
            notify('');
            asked = (room.state.players.find(({ id }) => id === room.state.youId)?.roll?.tries ?? 0) + 1;
            room.roll();
        },
        onShow: player => openRoll(root, player, player.id === room.state.youId && !room.state.started ? rolls.onRoll : null),
    };
    const onFear = ({ name }) => askFear(root, {
        name,
        onAnswer: fear => {
            notify('');
            room.setFear(fear);
        },
    });
    // The dice only roll for someone who pressed the button, not when a card brings back an old roll.
    // Holds which try was asked for, because a friend's new roll takes a moment to arrive.
    let asked = 0;
    let ended = false;
    forget = room.subscribe(state => {
        if (!isHost && state.started && !state.ended) {
            moveOn();
            openRemoteStory(room);
            return;
        }
        if (state.ended) {
            if (ended) return;
            ended = true;
            [ready, input, send].forEach(node => { node.disabled = true; });
            dialog(root, 'You left the room', el('p', '', state.ended)).addEventListener('close', () => root.close());
            return;
        }
        const alone = state.players.length === 1;
        const full = state.players.length >= MAX_SEATS;
        const has = idea => (isHost ? isOn(idea) : state.ideas.some(({ id }) => id === idea));
        const rolling = has('tiers');
        const fearing = has('phobias');
        const you = state.players.find(player => player.id === state.youId);
        const landed = asked && rolling && you?.roll?.tries >= asked;
        if (landed || !rolling) asked = 0;
        if (landed) playRoll(root, you, rolls.onRoll);
        draw(seats, [state.players, state.youId, rolling, fearing, Boolean(state.card)], () => [
            ...state.players.map(player => seat(player, { youId: state.youId, onKick: isHost ? player => askKick(root, room, player) : null, rolls: rolling ? { ...rolls, hasCard: Boolean(state.card) } : null, onFear: fearing ? onFear : null, onPersona })),
            ...Array.from({ length: MAX_SEATS - state.players.length }, () => {
                const open = button('rr-seat rr-open', isHost ? 'fa-plus' : 'fa-chair', isHost ? 'Invite a friend' : 'Open seat', invite);
                open.disabled = !isHost;
                return open;
            }),
            ...(full ? [] : [openLine(MAX_SEATS - state.players.length, isHost ? invite : null)]),
        ]);
        draw(requests, [state.requests, full], () => requestRows(room));
        waitingText.textContent = state.hostAway ? 'The connection to the host dropped. Reconnecting...'
            : alone ? 'Just you so far.' : `${state.players.filter(player => player.status === 'ready').length} of ${state.players.length} ready`;
        seats.classList.toggle('rr-alone', alone);
        ready.hidden = alone;
        check.hidden = alone;
        joinOther.hidden = !alone || state.door !== 'closed';
        lock.hidden = state.door === 'closed';
        lock.querySelector('span').textContent = state.locked ? 'Unlock room' : 'Lock room';
        lock.querySelector('i').className = `fa-solid ${state.locked ? 'fa-lock' : 'fa-lock-open'}`;

        const { card } = state;
        const art = fullPicture(card?.avatar);
        draw(cardView, [card?.name, card?.blurb, art], () => [
            ...(art ? [portrait('rr-session-back', '', art)] : []),
            card ? portrait('rr-session-art', card.name, art) : el('div', 'rr-session-art'),
            el('div', 'rr-session-text', el('strong', '', card?.name ?? 'No card chosen'),
                el('p', '', card ? card.blurb : isHost ? 'Only the card you pick is shown to the room.' : 'It appears here once the host picks one.')),
            ...(isHost ? [button('rr-button', 'fa-address-card', card ? 'Change card' : 'Choose character card', choose)] : []),
        ]);

        if (!isHost) {
            draw(ideasView, state.ideas, () => [el('h3', '', 'Switched on by the host'),
                ...(state.ideas.length ? [tagList(state.ideas), button('rr-button rr-ideas-open', 'fa-lightbulb', `Ideas switched on (${state.ideas.length})`, () => openIdeas(root, room.state.ideas))] : [el('p', 'rr-hint', 'No extras.')])]);
        }

        draw(messages, state.chat, () => (state.chat.length
            ? state.chat.map(({ name, text }) => (name ? el('p', '', el('strong', '', `${name}: `), text) : el('p', 'rr-hint', text)))
            : [el('p', 'rr-hint', 'Nothing said yet.')]));
        messages.scrollTop = messages.scrollHeight;

        const isReady = you?.status === 'ready';
        ready.setAttribute('aria-pressed', String(isReady));
        ready.querySelector('span').textContent = isReady ? 'Not ready' : 'Ready';

        const blocker = room.startBlocker() || (alone || inApp() ? '' : 'This only works inside SillyTavern or TauriTavern');
        start.disabled = Boolean(blocker);
        start.title = blocker;
    });

    // Escape should not throw everyone out of the room.
    root.addEventListener('cancel', event => {
        if (event.target === root && room.state.players.length > 1) event.preventDefault();
    });
    root.addEventListener('close', event => {
        if (event.target === root) leave();
    });

    document.body.append(root);
    root.showModal();
}
