// The roleplay screen: the shared story, whose turn it is, and everyone's stats.
import { getBackground } from '../backgrounds.js';
import { createChat } from '../combat/chat.js';
import { openClassic } from '../combat/classic/ui.js';
import { pickFight } from '../combat/picker.js';
import { describeResult } from '../combat/result.js';
import { toggle } from '../controls.js';
import { openInvite, requestRows } from '../door.js';
import { openRoll, playRoll } from '../dice.js';
import { button, dialog, el, icon, portrait } from '../dom.js';
import { describeFate, rollFate } from '../fate.js';
import { createGamesWindow, isYourMove } from '../games/games-ui.js';
import { findGame } from '../games/games.js';
import { fullPicture } from '../host.js';
import { createOptions } from '../options.js';
import { createAchievements } from './achievements.js';
import { createEntrance } from './arrival-ui.js';
import { createBallot } from './ballot.js';
import { endingsOf, findEntry } from './codex.js';
import { createCodex } from './codex-ui.js';
import { MAX_SEATS } from '../room.js';
import { findPicture, onPicture } from '../pictures.js';
import { triesLeft } from '../tiers.js';
import { openIdeas } from '../tags.js';
import { findLine } from '../wiki.js';
import { createDossier, vital } from './dossier.js';
import { createFarewell, openLetter } from './farewell-ui.js';
import { createPastView } from './past-ui.js';
import { openPin } from './quotes-ui.js';
import { createRealm } from './realm-ui.js';
import { createPhobia } from './phobia-ui.js';
import { fightDeeds } from './self.js';
import { createStory } from './session.js';
import { createSkipView } from './skip-ui.js';
import { has } from './split.js';
import { createSplitView } from './split-ui.js';
import { createSummaryWindow } from './summary-ui.js';
import { ORDERS } from './turns.js';
import { createWhisperView } from './whisper-ui.js';
import { createWrapWindow } from './wrap-ui.js';

const LIVE_MS = 60;
const WIDE = '(min-width: 1001px)';

// Pictures of friends are long texts, so only a part of them is compared.
const mark = (src = '') => (src.length > 300 ? `${src.length} ${src.slice(-60)}` : src);

// "remote" is the story of another host. "room" holds the friends, and is missing in the sample.
export function openStory({ key = '', title, avatar = '', players, youId, chat, world = null, talk = null, sourceFor, duelFor = null, remote = null, room = null, onBackground = () => {}, onStart = () => () => {} }) {
    if (document.getElementById('reading_room')) return;

    const story = remote ?? createStory({ players, youId, chat, world });
    const { state, turns, settings } = story;
    const isHost = Boolean(players.find(player => player.id === youId)?.host);
    // Friends can come and go, so the players are looked at anew each time.
    const solo = () => players.length === 1;
    const cardPicture = () => fullPicture(remote ? room.state.card?.avatar : avatar);
    const playerOf = name => players.find(player => player.name.toLowerCase() === name.toLowerCase());
    const pictures = new Map();
    const looks = new Map();
    const over = new AbortController();

    const root = el('dialog', 'rs-root');
    root.id = 'reading_room';
    root.setAttribute('aria-label', `Roleplay: ${title}`);

    let closed = false;
    // What the side panel shows: "stats", "options" or nothing.
    let panel = matchMedia(WIDE).matches ? 'stats' : '';
    let ignoredFight = null;
    let shownTracker = null;
    let shownStats = '';
    let updatedAt = '';
    let liveTimer = 0;
    const cache = new Map();

    // Messages
    const list = el('div', 'rs-list');
    list.tabIndex = 0;
    list.setAttribute('role', 'log');
    list.setAttribute('aria-label', 'Story');
    const liveText = el('div', 'rs-text');
    const live = el('article', 'rs-message rs-live', portrait('rs-face', title, cardPicture()), el('div', 'rs-body', el('header', 'rs-name', el('strong', '', title)), liveText));

    // With the vote on, the group decides, so there is nothing to confirm first.
    const isVoting = () => story.canAsk() && !solo();

    function askEdit(message) {
        const author = message.player && playerOf(message.name);
        if (author?.away && author.id !== youId) {
            dialog(root, 'Not right now', el('p', '', `${author.name} is away, and only they can agree to a change of what they wrote.`));
            return;
        }
        const text = el('textarea', 'rs-edit');
        text.value = message.raw;
        text.maxLength = 8000;
        text.setAttribute('aria-label', 'The new text');
        const box = dialog(root, 'Change this message', text, el('div', 'rs-choices', button('rr-button rr-primary', 'fa-check', 'Change it', () => {
            box.close();
            story.change(youId, { kind: 'edit', id: message.id, text: text.value });
        }), button('rr-button', 'fa-xmark', 'Keep it', () => box.close())));
        text.focus();
    }

    function askDelete(message) {
        if (isVoting()) {
            story.change(youId, { kind: 'delete', id: message.id });
            return;
        }
        const box = el('dialog', 'rr-picker rs-confirm');
        const yes = button('rr-button rr-primary', 'fa-trash', 'Delete', () => {
            box.close();
            story.change(youId, { kind: 'delete', id: message.id });
        });
        box.append(el('h2', '', 'Delete this message?'),
            el('p', '', message.swipes > 1 ? `This removes all ${message.swipes} versions of it from the chat. It cannot be undone.` : 'This removes it from the chat. It cannot be undone.'),
            el('div', 'rs-choices', yes, button('rr-button', 'fa-xmark', 'Keep it', () => box.close())));
        box.addEventListener('close', () => box.remove());
        root.append(box);
        box.showModal();
    }

    // The quote wall, or undefined while the idea is off.
    const wall = () => story.realm().find(({ id }) => id === 'quotes')?.value;

    function messageNode(message, canPin) {
        const version = JSON.stringify([message.text, message.swipe, message.swipes, message.name, mark(message.avatar), story.canAsk(), canPin]);
        const known = cache.get(message.id);
        if (known?.version === version) return known.node;
        const text = el('div', 'rs-text');
        text.innerHTML = message.html();
        const tools = [];
        if (canPin) tools.push(button('rr-icon rs-delete', 'fa-thumbtack', 'Pin a quote', () => openPin(root, { message, wall: wall() ?? [], onPin: wish => story.quote(youId, wish) })));
        // A friend only has the first part of a very long message, so they cannot change it.
        if (story.canAsk() && (isHost || (message.player && message.raw.length < 8000))) tools.push(button('rr-icon rs-delete', 'fa-pen', 'Change this message', () => askEdit(message)));
        if (isHost || story.canAsk()) tools.push(button('rr-icon rs-delete', 'fa-trash', 'Delete this message', () => askDelete(message)));
        const node = el('article', message.player ? 'rs-message rs-player' : 'rs-message',
            portrait('rs-face', message.name, fullPicture(message.avatar)),
            el('div', 'rs-body', el('header', 'rs-name', el('strong', '', message.name), ...tools), text));
        cache.set(message.id, { version, node });
        return node;
    }

    function replyTools(message) {
        const back = button('rr-icon', 'fa-chevron-left', 'Previous version', () => story.change(youId, { kind: 'swipe', id: message.id, step: -1 }));
        back.disabled = message.swipe === 0;
        const next = button('rr-icon', 'fa-chevron-right', 'Next version', () => story.change(youId, { kind: 'swipe', id: message.id, step: 1 }));
        next.disabled = message.swipe >= message.swipes - 1;
        return el('div', 'rs-tools', ...(message.swipes > 1 ? [back, el('span', '', `${message.swipe + 1} / ${message.swipes}`), next] : []),
            button('rr-button', 'fa-rotate', 'Write another version', () => story.change(youId, { kind: 'another', id: message.id })));
    }

    function renderLive() {
        clearTimeout(liveTimer);
        liveTimer = 0;
        if (closed) return;
        const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        if (state.live) liveText.innerHTML = story.format(state.live);
        else liveText.replaceChildren(el('span', 'rs-waiting', 'Writing...'));
        if (atEnd) list.scrollTop = list.scrollHeight;
    }

    let shownFace = mark(cardPicture());
    let shownList = '';
    function renderMessages() {
        const writing = turns.state.phase === 'writing';
        const messages = story.messages();
        list.classList.toggle('rs-busy', !writing);
        const face = mark(cardPicture());
        if (face !== shownFace) {
            shownFace = face;
            live.firstChild.replaceWith(portrait('rs-face', title, cardPicture()));
        }
        const canPin = Boolean(wall());
        const loading = story.isLoaded?.() === false;
        const shape = JSON.stringify([writing, loading, story.canAsk(), canPin, messages.map(message => [message.id, message.text, message.swipe, message.swipes, mark(message.avatar)])]);
        if (shape !== shownList) {
            const atEnd = !shownList || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
            shownList = shape;
            const nodes = messages.map(message => messageNode(message, canPin));
            const last = messages.at(-1);
            if (!writing) nodes.push(live);
            else if ((isHost || story.canAsk()) && last && !last.player) nodes.push(replyTools(last));
            list.replaceChildren(...(nodes.length ? nodes : [el('p', 'rr-hint', loading ? 'Loading the story...' : 'Nothing has happened yet. Write the first message.')]));
            if (atEnd) list.scrollTop = list.scrollHeight;
        }
        if (!writing && !liveTimer) liveTimer = setTimeout(renderLive, LIVE_MS);
    }

    // Turns and writing
    const cast = el('div', 'rs-cast');
    cast.setAttribute('role', 'group');
    cast.setAttribute('aria-label', 'Who is in this story');
    const status = el('p', 'rs-status');
    status.setAttribute('role', 'status');
    const problem = el('p', 'rs-problem');
    problem.setAttribute('role', 'alert');
    const ready = button('rr-button', 'fa-circle-check', 'Ready', () => story.ready(youId));
    const now = button('rr-button', 'fa-feather', 'Generate now', () => story.reply());
    const stop = button('rr-button', 'fa-stop', 'Stop', () => story.stop());
    const input = el('textarea');
    input.rows = 2;
    input.maxLength = 8000;
    input.setAttribute('aria-label', 'Your message');
    const send = button('rr-button rr-primary rs-send', 'fa-paper-plane', 'Send', () => {});
    send.type = 'submit';
    const form = el('form', 'rs-form', input, send);

    async function submit() {
        const text = input.value;
        if (!text.trim() || send.disabled) return;
        send.disabled = true;
        // With friends it takes a moment until the host has the message.
        input.readOnly = true;
        try {
            if (!await story.post(youId, text)) return;
            input.value = '';
            // Nobody else to wait for.
            if (solo()) story.ready(youId);
        } catch (error) {
            state.problem = `Your message was not sent. ${error.message || ''}`.trim();
        } finally {
            input.readOnly = false;
            if (!closed) render();
        }
    }
    form.addEventListener('submit', event => {
        event.preventDefault();
        submit();
    });
    input.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !matchMedia('(pointer: fine)').matches) return;
        event.preventDefault();
        submit();
    });

    function castCard({ name, picture, status = '', className = '' }) {
        const person = settings.stats ? state.tracker?.people.find(item => item.name.toLowerCase() === name.toLowerCase()) : null;
        const node = el(person ? 'button' : 'div', `rr-seat rs-card ${className}`, portrait('rr-portrait', name, picture),
            el('div', 'rr-plate', el('strong', '', name), ...(titleOf(name) ? [el('span', 'rw-title', titleOf(name))] : []), ...(status ? [el('span', 'rr-status', status)] : []),
                ...(person?.here ? [el('div', 'rs-bars', ...person.bars.slice(0, 2).map(bar => vital(bar, false)))] : [])));
        if (person) {
            node.type = 'button';
            node.title = `Open the dossier of ${name}`;
            node.addEventListener('click', () => dossier.open(person.name));
        }
        return node;
    }

    function playerCard(player, writing) {
        const { order, ready: done, posted } = turns.state;
        const isReady = done.includes(player.id);
        const isCurrent = writing && order === 'round' && turns.current()?.id === player.id;
        const waiting = isCurrent ? (player.id === youId ? 'Your turn' : 'Their turn') : posted.includes(player.id) ? 'Posted' : 'Not ready';
        const dead = story.isDead(player.id);
        const party = splitView.isApart() ? story.split(youId).who : null;
        const status = player.away ? 'Away' : dead ? 'Gone' : story.isOut(player.id) ? 'Playing' : party ? (has(party, player.name) ? 'Here' : 'Elsewhere') : !writing ? 'Reading' : isReady ? (order === 'round' ? 'Done' : 'Ready') : waiting;
        return castCard({
            name: player.name, picture: fullPicture(player.avatar), status: solo() && !dead ? '' : status,
            className: `${isReady && !player.away && !dead ? 'rr-ready' : ''}${isCurrent ? ' rs-current' : ''}${player.away || dead ? ' rr-away' : ''}`,
        });
    }

    const titleOf = name => story.realm().find(({ id }) => id === 'titles')?.value?.findLast(({ who }) => who.toLowerCase() === name.toLowerCase())?.name ?? '';
    let shownCast = '';
    function renderCast() {
        const writing = turns.state.phase === 'writing';
        const { order, ready: done, posted } = turns.state;
        const shape = JSON.stringify([splitView.isApart() && story.split(youId).who, writing, order, done, posted, turns.current()?.id, settings.stats, mark(cardPicture()), players.map(player => [player.id, player.name, player.away, story.isOut(player.id), story.isDead(player.id), mark(player.avatar), titleOf(player.name)]),
            state.tracker?.people.map(person => [person.name, person.here, person.bars])]);
        if (shape === shownCast) return;
        shownCast = shape;
        const held = [...cast.children].indexOf(document.activeElement);
        cast.replaceChildren(
            castCard({ name: title, picture: cardPicture(), status: writing ? '' : 'Writing...', className: writing ? 'rs-teller' : 'rs-teller rs-current' }),
            ...players.map(player => playerCard(player, writing)));
        if (held >= 0) cast.children[held]?.focus();
    }

    function statusText(writing) {
        if (room?.state.hostAway) return 'The connection to the host dropped. Reconnecting...';
        if (!writing) return 'The AI is writing.';
        const skipping = story.skipping();
        if (skipping?.stage === 'passing') return 'Time goes by.';
        if (solo()) return '';
        if (skipping) return 'The story goes on after the time skip.';
        if (story.split(youId)) return 'The story goes on when the party meets again.';
        if (story.past()) return 'The story goes on after the flashback.';
        const dying = farewellPart()?.dying.filter(name => !playerOf(name)?.away) ?? [];
        if (dying.length) return `The story waits for the last moment of ${dying.join(' and ')}.`;
        if (players.every(player => player.away || story.isOut(player.id))) return 'Everyone is in a side game, so the story waits.';
        if (state.fighting && !turns.waitingFor().length) return 'The AI replies after the fight.';
        if (!turns.waitingFor().length && story.votes().list.some(vote => vote.kind !== 'path')) return 'The AI replies after the vote.';
        if (turns.state.order === 'round') {
            const player = turns.current();
            if (!player) return '';
            return player.id === youId ? 'It is your turn. Post, then end your turn.' : `Waiting for ${player.name} to take their turn.`;
        }
        const waiting = turns.waitingFor().map(player => (player.id === youId ? 'you' : player.name));
        return waiting.length ? `The AI replies when everyone is ready. Waiting for ${waiting.join(', ')}.` : '';
    }

    function renderTurns() {
        const writing = turns.state.phase === 'writing';
        const round = turns.state.order === 'round';
        status.textContent = statusText(writing);
        problem.textContent = state.problem;
        problem.hidden = !state.problem;
        const mine = turns.state.ready.includes(youId);
        const playing = story.isOut(youId);
        const apart = Boolean(story.split(youId));
        ready.hidden = solo() || !writing || playing || apart;
        ready.disabled = round && turns.current()?.id !== youId;
        ready.setAttribute('aria-pressed', String(mine));
        ready.querySelector('span').textContent = round ? (turns.state.posted.includes(youId) ? 'End turn' : 'Pass') : mine ? 'Not ready' : 'Ready';
        now.hidden = !isHost || !writing;
        now.disabled = Boolean(story.past()) || apart;
        stop.hidden = !isHost || writing;
        send.disabled = !turns.canPost(youId) || apart;
        input.placeholder = playing ? 'You can write now and send it once you get up from your side game.' : writing && send.disabled ? 'You can write now and send it on your turn.' : 'What do you do?';
    }

    const ballot = createBallot({ story, players, youId, isHost });
    const skipView = createSkipView({ parent: root, story, players, youId, isHost });
    const pastView = createPastView({ parent: root, story, players, youId, isHost });
    const whisperView = createWhisperView({ parent: root, story, players, youId });
    const splitView = createSplitView({ parent: root, story, players, youId, isHost, faceOf: name => fullPicture(playerOf(name)?.avatar) ?? '', teller: () => ({ name: title, picture: cardPicture() ?? '' }) });

    // Side games
    const gamesWindow = createGamesWindow({ parent: root, story, players, youId, talk });
    const gameBar = el('div', 'rs-banner rg-bar');
    let shownGames = '';
    function renderGames() {
        const tables = story.hasGames() ? story.tables() : [];
        const mine = tables.find(table => table.seats.includes(youId));
        const yours = Boolean(mine && isYourMove(mine, youId));
        gamesWindow.update();
        const shape = JSON.stringify([story.hasGames(), solo(), mine?.kind, Boolean(mine?.game), yours, tables.some(table => !table.game)]);
        if (shape === shownGames) return;
        shownGames = shape;
        gamesButton.hidden = !story.hasGames() || (solo() && !mine);
        // A dot says that it is your move, or that someone waits for players.
        for (const node of [gamesButton, menuButton]) node.querySelector('.rg-dot').hidden = !(mine ? yours : tables.some(table => !table.game));
        gamesButton.title = yours ? 'Games, it is your move' : 'Games';
        gameBar.hidden = !mine;
        if (!mine) return;
        const { name, icon: symbol } = findGame(mine.kind);
        gameBar.replaceChildren(icon(symbol), el('p', '', `${name}: ${!mine.game ? 'waiting for someone to join.' : yours ? 'it is your move.' : 'waiting for the others.'}`),
            button('rr-button rr-primary', 'fa-dice', 'Open the game', gamesWindow.open), button('rr-button', 'fa-book-open', 'Back to the story', () => story.play(youId, { do: 'leave' })));
    }

    // Fights
    const banner = el('div', 'rs-banner');
    function startFight() {
        if (!players.some(player => !player.away && !story.isDead(player.id))) {
            dialog(root, 'Nobody can fight', el('p', '', solo() ? 'Your character is dead. Write on in the story instead.' : 'Everyone who is here is dead. Write on in the story instead.'));
            return;
        }
        pickFight(mode => {
            // The host's fight cannot run without the host, so they get up from their side game.
            if (story.isOut(youId)) story.play(youId, { do: 'leave' });
            return {
                ...sourceFor(mode, story.fullBook(), story.current()),
                // Returns what the players are told about it on the last screen of the fight.
                ended(fight, narration) {
                    // Everyone who fought left while the host was watching, so there is nothing to tell.
                    if (!fight.party.length) return '';
                    const now = story.current();
                    const fate = rollFate(fight, now);
                    const { deeds, text, fact } = settings.stats ? fightDeeds(fight, fate, now) : { deeds: [], text: '', fact: '' };
                    story.fightEnded([describeResult(fight, narration), describeFate(fate), fact].filter(Boolean).join('\n'), fate, endingsOf(fight), deeds);
                    return [fate?.text, text].filter(Boolean).join(' ');
                },
            };
        });
    }
    if (duelFor) {
        story.onDuel(pair => {
            if (document.getElementById('reading_classic') || document.getElementById('reading_combat')) throw new Error('Another fight is still open.');
            const source = duelFor(pair, story.fullBook(), story.current());
            if (story.isOut(youId)) story.play(youId, { do: 'leave' });
            document.getElementById('reading_fight')?.close();
            openClassic({
                ...source,
                ended(fight, narration) {
                    story.duelEnded(describeResult(fight, narration), fight);
                    return '';
                },
            });
        });
    }
    function askDuel() {
        const others = players.filter(player => player.id !== youId).map(player => {
            const node = button('rr-button', 'fa-khanda', player.name, () => {
                box.close();
                story.challenge(youId, player.id);
            });
            node.disabled = player.away || story.isOut(player.id);
            return node;
        });
        const box = dialog(root, 'Challenge a friend to a duel', el('p', '', 'You fight each other turn by turn while the rest watch. It only starts if they accept.'), ...others);
    }
    // A friend who left the fight can go back to it. Someone who came later has to wait.
    function showFriendFight() {
        const canReturn = remote.fight.canReturn();
        banner.hidden = !canReturn && (!state.fighting || remote.fight.isIn());
        if (banner.hidden) return;
        banner.replaceChildren(icon('fa-hand-fist'), el('p', '', canReturn ? 'The fight goes on without you. Your character defends until you are back.' : 'Your friends are in a fight. You join the next one.'),
            ...(canReturn ? [button('rr-button rr-primary', 'fa-hand-fist', 'Return to the fight', remote.fight.open)] : []));
    }
    function renderBanner() {
        if (remote && (state.fighting || remote.fight.canReturn())) {
            showFriendFight();
            return;
        }
        const idle = turns.state.phase === 'writing' && !state.tracking;
        const breaking = idle && !story.skipping() && !story.past() && !story.split(youId) && settings.stats && state.tracker?.fight && ignoredFight !== state.tracker;
        banner.hidden = !(state.fightResult || (breaking && isHost));
        if (banner.hidden) return;
        if (state.fightResult) {
            banner.replaceChildren(icon('fa-hand-fist'), el('p', '', 'The fight is over. The AI hears how it ended with its next reply.'));
            return;
        }
        banner.replaceChildren(icon('fa-hand-fist'), el('p', '', 'A fight is breaking out.'),
            button('rr-button rr-primary', 'fa-hand-fist', 'Play the fight', startFight),
            button('rr-button', 'fa-xmark', 'Keep it in the story', () => {
                ignoredFight = state.tracker;
                renderBanner();
            }));
    }

    // Stats
    const statsView = el('div', 'rs-scroll');
    const optionsView = el('div', 'rs-options');
    const sideTitle = el('h2');
    const side = el('aside', 'rr-panel rs-side', el('div', 'rs-side-top', sideTitle, button('rr-icon', 'fa-xmark', 'Close this panel', () => setPanel(''))), statsView, optionsView);

    function toggleFold(name) {
        const folded = settings.folded.includes(name) ? settings.folded.filter(item => item !== name) : [...settings.folded, name];
        story.save({ folded });
    }

    // Without this, a picture that cannot load would leave an empty frame instead of the initial.
    function dropBroken(name) {
        const picture = pictures.get(name);
        if (!picture) return;
        const probe = new Image();
        probe.addEventListener('error', () => {
            if (closed || pictures.get(name) !== picture) return;
            pictures.set(name, null);
            renderSide(true);
            renderCodex();
        }, { once: true });
        probe.src = picture.src;
    }

    async function loadArt(name, look) {
        const picture = await findPicture(name, look);
        const id = name.toLowerCase();
        if (closed || pictures.get(id) === picture || looks.get(id) !== JSON.stringify(look)) return;
        pictures.set(id, picture);
        renderSide(true);
        renderCodex();
        dropBroken(id);
    }

    // Players bring their own picture. Everyone else gets that of their card, or one the host's choices allow.
    function artOf(person) {
        if (remote) {
            const src = playerOf(person.name)?.avatar;
            return src ? { src, art: src } : remote.pictureOf(person.name);
        }
        const id = person.name.toLowerCase();
        const look = JSON.stringify(person.picture);
        const isNew = !pictures.has(id);
        const other = looks.get(id) !== look;
        looks.set(id, look);
        // The old picture stays until the one of the new form is there.
        if (!isNew && other && !playerOf(person.name)) loadArt(person.name, person.picture);
        if (isNew) {
            const player = playerOf(person.name);
            pictures.set(id, player?.avatar ? { ...player.credit, src: player.avatar, art: player.art ?? fullPicture(player.avatar) } : null);
            if (player) dropBroken(id);
            else loadArt(person.name, person.picture);
        }
        return pictures.get(id);
    }
    const forgetPictures = onPicture(id => {
        if (remote) return;
        for (const person of state.tracker?.people ?? []) {
            if ((!id || person.name.toLowerCase() === id) && !playerOf(person.name)) loadArt(person.name, person.picture);
        }
    });

    const canEdit = () => isHost && !state.tracking && turns.state.phase === 'writing';
    const dossier = createDossier({
        parent: root, artOf, canEdit,
        onEdit: (name, kind, stat, value) => (kind === 'bar' ? story.setBar(name, stat, value) : story.setAttribute(name, stat, value)),
        updated: () => updatedAt,
    });

    const personOf = name => (settings.stats ? state.tracker?.people.find(person => person.name.toLowerCase() === name.toLowerCase()) : null);
    // What the wiki says someone says. Asked once per person, and again when it becomes known who they are.
    const lines = new Map();
    function lineOf({ name }) {
        if (remote) return remote.lineOf(name);
        const look = findEntry(story.fullBook(), name)?.picture ?? null;
        const asked = JSON.stringify(look);
        const known = lines.get(name);
        if (known?.asked === asked) return known.line;
        const entry = { asked, line: known?.line ?? null };
        lines.set(name, entry);
        findLine(name, look).then(line => {
            entry.line = line;
            renderCodex();
        });
        return entry.line;
    }
    const codex = createCodex({
        parent: root, youName: players.find(player => player.id === youId)?.name ?? '', lineOf,
        // Someone in the stats has their newest look there, so both places ask for the same picture.
        artOf: ({ name }) => artOf(personOf(name) ?? { name, picture: remote ? null : findEntry(story.fullBook(), name)?.picture ?? null }),
        canOpen: name => Boolean(personOf(name)), openDossier: name => dossier.open(name),
    });
    function renderCodex() {
        if (closed) return;
        const has = story.hasCodex();
        codexButton.hidden = !has;
        codex.update(has ? story.codex() : null);
    }

    const faceOf = name => fullPicture(playerOf(name)?.avatar);
    const realm = createRealm({ parent: root, faceOf, youName: players.find(player => player.id === youId)?.name ?? '', isHost, act: wish => story.act(youId, wish), onLetter: writeLetter, onForget: n => story.recall(youId, { do: 'forget', n }), onUnpin: n => story.quote(youId, { do: 'remove', n }) });
    function writeLetter() { openLetter(root, { text: story.own()?.letter ?? '', onSave: letter => story.writeWill(youId, letter) }); }
    const farewellPart = () => story.realm().find(({ id }) => id === 'farewell')?.value ?? null;
    const wrapWindow = createWrapWindow({
        parent: root, story, faceOf, youId, isHost, isAlone: solo,
        youName: players.find(player => player.id === youId)?.name ?? '', onEnd: () => root.close(),
    });

    function plate(person, fresh) {
        const open = !settings.folded.includes(person.name);
        const enter = el('button', 'rd-plate-open', el('strong', '', person.name), el('small', '', person.here ? person.title || person.mood || (person.player ? 'Player' : '') : 'Not here'));
        enter.type = 'button';
        enter.setAttribute('aria-label', `Open the dossier of ${person.name}`);
        enter.addEventListener('click', () => dossier.open(person.name));
        const fold = button('rd-plate-fold', open ? 'fa-chevron-up' : 'fa-chevron-down', `${open ? 'Fold' : 'Unfold'} the stats of ${person.name}`, () => toggleFold(person.name));
        fold.setAttribute('aria-expanded', String(open));
        const node = el('section', `rd-plate${person.here ? '' : ' rd-gone'}`, el('div', 'rd-plate-head', enter, fold));
        const picture = artOf(person);
        if (picture?.src) {
            const art = el('div', 'rd-plate-art');
            art.style.backgroundImage = `url(${JSON.stringify(picture.src)})`;
            node.prepend(art);
        }
        if (open) {
            const notes = [person.mood, person.body, ...person.effects].filter(Boolean);
            node.append(el('div', 'rd-plate-body', ...person.bars.map(bar => vital(bar, fresh)), ...(notes.length ? [el('div', 'rd-mood', ...notes.map(note => el('span', '', note)))] : [])));
        }
        return node;
    }

    function sceneCard({ scene, goals }) {
        const when = [scene.date, scene.time, scene.weather].filter(Boolean).join(', ');
        const node = el('section', 'rs-scene', el('h2', '', scene.place || 'Somewhere'), ...(when ? [el('p', '', when)] : []));
        if (goals.length) node.append(el('h3', '', 'Goals'), el('ul', '', ...goals.map(goal => el('li', '', goal))));
        return node;
    }

    function sideContent(fresh) {
        if (!settings.stats) return [el('p', 'rr-hint', 'Stats are turned off. The host can turn them on under Options.')];
        const notes = [];
        if (state.tracking) notes.push(el('p', 'rs-waiting', 'Updating the stats...'));
        if (state.statsProblem) notes.push(el('p', 'rs-problem', state.statsProblem));
        if (isHost && story.canTrack() && (state.statsProblem || !state.tracker)) notes.push(button('rr-button', 'fa-rotate', 'Read the stats now', () => story.track()));
        if (!state.tracker) return [...notes, el('p', 'rr-hint', 'Stats appear after the next reply.')];
        const people = [...state.tracker.people].sort((a, b) => b.here - a.here);
        return [...notes, sceneCard(state.tracker), ...people.map(person => plate(person, fresh))];
    }

    function renderSide(force = false) {
        side.hidden = !panel;
        side.setAttribute('aria-label', panel === 'options' ? 'Options' : 'Stats');
        sideTitle.textContent = panel === 'options' ? 'Options' : 'Stats';
        statsView.hidden = panel !== 'stats';
        optionsView.hidden = panel !== 'options';
        root.classList.toggle('rs-with-side', Boolean(panel));
        stats.setAttribute('aria-pressed', String(panel === 'stats'));
        options.setAttribute('aria-pressed', String(panel === 'options'));

        const shape = JSON.stringify([settings.stats, state.tracking, state.statsProblem, story.canTrack(), turns.state.phase, settings.folded, ...(remote ? [remote.artVersion(), players.map(player => mark(player.avatar))] : [])]);
        const fresh = shownTracker !== state.tracker;
        if (!force && !fresh && shape === shownStats) return;
        shownStats = shape;
        if (fresh && state.tracker) updatedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        shownTracker = state.tracker;
        place.textContent = settings.stats ? state.tracker?.scene.place ?? '' : '';
        dossier.update(settings.stats ? state.tracker : null, fresh);
        const { scrollTop } = statsView;
        statsView.replaceChildren(...sideContent(fresh));
        statsView.scrollTop = scrollTop;
    }

    let shownBackground = '';
    function showBackground() {
        const src = remote ? remote.background() : getBackground(key);
        if (src === shownBackground) return;
        shownBackground = src;
        root.style.backgroundImage = src ? `url(${JSON.stringify(src)})` : '';
    }

    const summaryWindow = isHost && !remote ? createSummaryWindow({ parent: root, story }) : null;

    // The host's options for the story itself, with the exact notes the AI gets.
    function storyTab() {
        const notes = el('div', 'rs-notes');
        const order = el('div', 'rs-orders', ...ORDERS.map(([id, label, about]) => {
            const radio = el('input');
            Object.assign(radio, { type: 'radio', name: 'rs-order', checked: settings.order === id });
            radio.addEventListener('change', () => story.save({ order: id }));
            return el('label', 'rs-order', radio, el('span', '', el('strong', '', label), el('small', '', about)));
        }));
        const turnsPart = el('section', '', el('h3', '', 'Turns'), order);
        const summaryPart = el('section', '', el('h3', '', 'Summary'), button('rr-button', 'fa-book', 'Read the summary', () => summaryWindow.open()));
        const draw = () => {
            turnsPart.hidden = solo();
            summaryPart.hidden = !story.hasSummary();
            notes.replaceChildren(...story.notes().map(note => el('section', 'rs-note',
                toggle(note.label, note.on, on => story.save({ notesOff: on ? settings.notesOff.filter(id => id !== note.id) : [...settings.notesOff, note.id] })),
                el('p', 'rr-hint', note.about),
                note.hidden ? '' : note.text ? el('details', '', el('summary', '', 'Read it'), el('pre', '', note.text)) : el('p', 'rr-hint', 'Empty right now, so nothing is sent.'))));
        };
        const node = el('div', 'rr-tab-body', turnsPart,
            el('h3', '', 'Stats'),
            toggle('Keep stats for everyone', settings.stats, on => {
                story.save({ stats: on });
                draw();
            }),
            el('p', 'rr-hint', 'Uses one extra AI request after each reply.'),
            summaryPart,
            el('h3', '', 'Notes for the AI'),
            el('p', 'rr-hint', 'These are added to your own preset for each reply. Friends cannot see them.'),
            notes);
        draw();
        return { node, draw };
    }

    let hostOptions = null;
    function openOptions() {
        if (hostOptions) {
            hostOptions.refresh();
            return;
        }
        const notice = el('p', 'rs-notice');
        notice.setAttribute('role', 'status');
        hostOptions = createOptions({
            first: [['Story', 'fa-book-open', storyTab()]],
            getCard: () => (key ? { key } : null),
            notify: message => { notice.textContent = message; },
            signal: over.signal,
            onIdeas() {
                story.ideasChanged();
                room?.tellIdeas();
            },
            people: () => (state.tracker?.people ?? []).filter(person => !person.player).map(({ name, picture }) => ({ name, picture })),
            scene: () => {
                const { place: where, time, weather } = state.tracker?.scene ?? {};
                return [where, time, weather].filter(Boolean).join(', ');
            },
            onBackground() {
                showBackground();
                onBackground();
            },
        });
        optionsView.append(...hostOptions.nodes, notice);
    }

    function setPanel(next) {
        panel = next;
        if (panel === 'options') openOptions();
        renderSide();
    }

    const stats = button('rr-button', 'fa-chart-simple', 'Stats', () => setPanel(panel === 'stats' ? '' : 'stats'));
    const options = button('rr-button', 'fa-gear', 'Options', () => setPanel(panel === 'options' ? '' : 'options'));
    const codexButton = button('rr-button', 'fa-book-skull', 'Codex', () => codex.open());
    const worldButton = button('rr-button', 'fa-earth-europe', 'World', () => realm.open());
    const gamesButton = button('rr-button rg-toggle', 'fa-dice', 'Games', gamesWindow.open);
    gamesButton.append(el('b', 'rg-dot'));
    const duelButton = button('rr-button', 'fa-khanda', 'Duel', askDuel);
    const skipButton = button('rr-button', 'fa-forward', 'Skip time', skipView.open);
    const pastButton = button('rr-button', 'fa-clock-rotate-left', 'Flashback', pastView.open);
    const splitButton = button('rr-button', 'fa-code-branch', 'Split up', splitView.open);
    const whisperButton = button('rr-button', 'fa-user-secret', 'Whisper', whisperView.open);
    const extrasButton = button('rr-button', 'fa-lightbulb', 'Extras', () => openIdeas(root, room.state.ideas));
    // Spins that are left from the waiting room, or for someone who joined after it.
    let asked = 0;
    const yourSeat = () => room?.state.players.find(player => player.id === youId);
    const spin = () => {
        asked = (yourSeat()?.roll?.tries ?? 0) + 1;
        room.roll();
    };
    const rerollButton = button('rr-button', 'fa-dice-d20', 'Reroll', () => openRoll(root, yourSeat(), spin));
    rerollButton.hidden = true;
    const party = talk && (room || !solo()) ? createChat(root, { talk, players, youId }, { buttonClass: 'rr-button' }) : null;
    const place = el('p');
    // On phones everything but the chat waits behind one button. Wider screens show the menu as a part of the header.
    const menu = el('div', 'rs-menu', stats, codexButton, worldButton, gamesButton, duelButton, skipButton, pastButton, splitButton, whisperButton, rerollButton, ...(remote ? [extrasButton] : []));
    menu.id = 'reading_room_menu';
    const menuButton = button('rr-button rs-menu-button', 'fa-bars', 'Menu', () => openMenu(!isMenuOpen()));
    menuButton.append(el('b', 'rg-dot'));
    menuButton.setAttribute('aria-controls', menu.id);
    const book = el('button', 'rs-book', icon('fa-book-open'), el('b', 'rg-dot'));
    book.type = 'button';
    function tuck(on) {
        header.classList.toggle('rs-tucked', on);
        book.setAttribute('aria-expanded', String(!on));
        book.title = on ? 'Show the buttons' : 'Hide the buttons';
        book.setAttribute('aria-label', book.title);
    }
    book.addEventListener('click', () => tuck(!header.classList.contains('rs-tucked')));
    const header = el('header', 'rs-header', book, el('div', 'rs-title', el('h1', '', title), place), ...(party ? [party.toggle] : []), menuButton, menu);
    const isMenuOpen = () => header.classList.contains('rs-menu-open');
    function openMenu(on) {
        header.classList.toggle('rs-menu-open', on);
        menuButton.setAttribute('aria-expanded', String(on));
    }
    openMenu(false);
    tuck(false);
    menu.addEventListener('click', event => { if (event.target.closest('button')) openMenu(false); });
    root.addEventListener('pointerdown', event => { if (!header.contains(event.target)) openMenu(false); });
    const fight = button('rr-button', 'fa-hand-fist', 'Fight', startFight);
    if (isHost) {
        menu.append(fight, ...(room ? [button('rr-button', 'fa-user-plus', 'Invite', () => openInvite(root, room, { manage: true }))] : []), options);
    }
    menu.append(button('rr-icon', 'fa-right-from-bracket', 'Leave the roleplay', () => leaveStory()));

    function leaveStory() {
        if (isHost && story.wrap()) {
            wrapWindow.open();
            return;
        }
        if (isHost && story.canWrap()) {
            const box = dialog(root, 'End the session?', el('p', '', `The AI can write up what happened first.${solo() ? '' : ' Everyone sees it together, and leaves when you end it.'} The chat stays saved in your app.`),
                el('div', 'rs-choices', button('rr-button rr-primary', 'fa-feather', 'Write up the session', () => {
                    box.close();
                    story.beginWrap();
                }), button('rr-button', 'fa-right-from-bracket', solo() ? 'Just leave' : 'End it for everyone now', () => root.close())));
            return;
        }
        if (!isHost || !room || solo()) {
            root.close();
            return;
        }
        dialog(root, 'End the session?', el('p', '', 'The story runs on your setup, so everyone else leaves too. The chat stays saved in your app.'),
            button('rr-button rr-primary', 'fa-right-from-bracket', 'End it for everyone', () => root.close()));
    }

    const requests = el('div', 'rr-requests');
    requests.setAttribute('aria-live', 'polite');
    let shownRequests = '[]';
    function renderRoom() {
        if (party) party.toggle.hidden = solo();
        if (!room) return;
        extrasButton.hidden = !room.state.ideas?.length;
        const you = yourSeat();
        rerollButton.hidden = !you?.roll || !triesLeft(you.roll);
        rerollButton.disabled = state.fighting;
        rerollButton.title = you?.roll ? `Reroll your stats, ${triesLeft(you.roll)} left` : '';
        if (asked && you?.roll?.tries >= asked) {
            asked = 0;
            playRoll(root, you, spin);
        }
        const shape = JSON.stringify([room.state.requests.map(request => request.id), players.length >= MAX_SEATS]);
        if (shape === shownRequests) return;
        shownRequests = shape;
        requests.replaceChildren(...requestRows(room));
    }

    const phobia = createPhobia({ parent: root, story, youId, name: players.find(player => player.id === youId)?.name ?? '' });
    const entrance = createEntrance({ parent: root, story, youId });
    const farewell = createFarewell({ parent: root, story, youId, youName: players.find(player => player.id === youId)?.name ?? '' });
    const achievements = createAchievements(root);
    function render() {
        if (closed) return;
        achievements.show(state.achievements);
        if (remote) showBackground();
        renderRoom();
        const wasApart = splitView.isApart();
        splitView.update(story.split(youId));
        const apart = splitView.isApart();
        list.hidden = apart;
        desk.hidden = apart;
        renderMessages();
        if (wasApart && !apart) list.scrollTop = list.scrollHeight;
        renderTurns();
        renderCast();
        ballot.render();
        renderGames();
        duelButton.hidden = !story.canDuel() || solo();
        duelButton.disabled = turns.state.phase !== 'writing' || state.fighting || story.isOut(youId) || Boolean(story.skipping() || story.past() || story.split(youId)) || story.votes().list.some(vote => vote.kind !== 'path');
        skipButton.hidden = !story.hasSkip();
        skipButton.disabled = duelButton.disabled || Boolean(story.wrap());
        skipView.update(story.skipping());
        pastButton.hidden = !story.hasPast() || solo();
        pastButton.disabled = skipButton.disabled;
        pastView.update(story.past());
        splitButton.hidden = !story.hasSplit() || solo();
        splitButton.disabled = skipButton.disabled;
        whisperButton.hidden = !story.own()?.whispers || solo();
        whisperView.update(story.own()?.whispers ?? null);
        fight.disabled = Boolean(story.skipping() || story.past() || story.split(youId));
        renderBanner();
        renderSide();
        renderCodex();
        worldButton.hidden = !story.realm().length;
        // Too many buttons to fit with their names, not counting the one to leave.
        header.classList.toggle('rs-crowded', [party?.toggle, ...menu.children].filter(node => node && !node.hidden).length > 6);
        for (const node of header.querySelectorAll('.rr-button')) node.title ||= node.querySelector('span')?.textContent ?? '';
        realm.update(story.realm());
        wrapWindow.update(story.wrap());
        phobia.update(story.own());
        entrance.update(story.own());
        farewell.update(story.own(), farewellPart());
        if (turns.state.phase === 'writing') summaryWindow?.update();
    }

    const desk = el('div', 'rs-desk', problem, el('div', 'rs-actions', status, ready, now, stop), form);
    root.append(el('div', 'rs-shell', header, cast,
        el('main', 'rr-panel rs-main', requests, wrapWindow.bar, realm.offer, realm.court, realm.bar, splitView.bar, list, splitView.node, ballot.node, skipView.node, pastView.node, whisperView.node, gameBar, banner, desk), side));
    showBackground();

    root.addEventListener('keydown', event => event.stopPropagation());
    // Escape should not throw away a half-written message.
    root.addEventListener('cancel', event => {
        if (event.target !== root) return;
        if (isMenuOpen()) {
            openMenu(false);
            event.preventDefault();
            return;
        }
        const drawer = panel && !matchMedia(WIDE).matches;
        if (drawer) setPanel('');
        if (drawer || input.value.trim() || (room && !solo())) event.preventDefault();
    });
    let leave = () => {};
    let forgetRoom = () => {};
    let ended = false;
    root.addEventListener('close', event => {
        if (event.target !== root) return;
        closed = true;
        clearTimeout(liveTimer);
        over.abort();
        achievements.close();
        farewell.close();
        splitView.close();
        codex.close();
        realm.close();
        wrapWindow.close();
        gamesWindow.close();
        forgetPictures();
        leave();
        forgetRoom();
        story.close();
        room?.close();
        root.remove();
    });

    document.body.append(root);
    root.showModal();
    story.subscribe(render);
    list.scrollTop = list.scrollHeight;
    leave = onStart(story);
    if (!room) return;
    forgetRoom = room.subscribe(state => {
        if (state.ended && !ended) {
            ended = true;
            if (!wrapWindow.showOver(state.ended)) dialog(root, 'You left the room', el('p', '', state.ended)).addEventListener('close', () => root.close());
        }
        render();
    });
}
