// The side games screen: the tables, and the game at the one you look at. It works the same for the host and for friends.
import { createChat } from '../combat/chat.js';
import { button, dialog, el, icon, portrait } from '../dom.js';
import { fullPicture } from '../host.js';
import { isCheck, legalMoves, nameOf as squareName, readFen } from './chess.js';
import { findGame, GAMES } from './games.js';

const SPIN_MS = 2800;
const PIECES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const ENDS = {
    mate: 'Checkmate.', resign: 'Resigned.', draw: 'You agreed on a draw.', stalemate: 'Stalemate, so it is a draw.', material: 'Nobody has enough pieces left to win, so it is a draw.',
    quiet: 'Too many moves without progress, so it is a draw.', repeat: 'The same position came up three times, so it is a draw.',
};
const BOTTLE = '<svg viewBox="0 0 60 200" aria-hidden="true"><path d="M23 4h14v10l-1 36c0 12 14 18 14 38v98q0 10-10 10H20q-10 0-10-10V88c0-20 14-26 14-38l-1-36z" fill="#2f6b4a" stroke="#9fd8b4" stroke-width="2"/><path d="M10 112h40v46H10z" fill="#e2cfa2"/><path d="M17 92v84" stroke="#c9f0d6" stroke-width="3" stroke-linecap="round" opacity=".55"/><path d="M22 2h16v12H22z" fill="#a8703c"/></svg>';

// Whether the game waits for something only this player can do.
export function isYourMove({ kind, game }, youId) {
    if (!game) return false;
    if (kind === 'chess') return !game.end && ((game.offer && game.offer !== youId) || (game.fen.split(' ')[1] === 'w' ? game.white : game.black) === youId);
    if (kind === 'rather') return !game.open && !game.picked.includes(youId);
    return game.step === 'do' ? game.who === youId : game.step !== 'done' && game.turn === youId;
}

export function createGamesWindow({ parent, story, players, youId, talk }) {
    let box = null;
    let body = null;
    let shown = 0;
    let seat = 0;
    let shape = '';
    // Chess: the chosen piece, the square the keyboard is on, and the pawn move that still needs a piece.
    let picked = -1;
    let cursor = 60;
    let promoting = null;
    let fen = '';
    // Whether the box for an own card is open, and what was typed so far.
    let writing = false;
    const drafts = new Map();
    let angle = 0;
    let spun = null;
    let spinTimer = 0;

    const playerOf = id => players.find(player => player.id === id);
    const nameOf = id => (id === youId ? 'You' : playerOf(id)?.name ?? 'Someone');
    const is = id => (id === youId ? 'You are' : `${nameOf(id)} is`);
    const face = id => portrait('rg-face', playerOf(id)?.name ?? '?', fullPicture(playerOf(id)?.avatar));
    const play = wish => story.play(youId, wish);
    const isIn = table => table.seats.includes(youId);
    const redraw = change => () => {
        change();
        draw();
    };

    function press(className, symbol, label, onClick) {
        const node = button(className, symbol, label, onClick);
        node.dataset.key = label;
        return node;
    }
    const act = (table, className, symbol, label, wish) => press(className, symbol, label, () => play({ do: 'act', n: table.n, ...wish() }));

    function field(key, label, max) {
        const node = el('input');
        Object.assign(node, { type: 'text', maxLength: max, placeholder: label, value: drafts.get(key) ?? '', autocomplete: 'off' });
        node.setAttribute('aria-label', label);
        node.dataset.key = key;
        node.addEventListener('input', () => drafts.set(key, node.value));
        return node;
    }
    const take = (...keys) => keys.map(key => {
        const value = drafts.get(key) ?? '';
        drafts.delete(key);
        return value;
    });
    function form(onSubmit, ...children) {
        const node = el('form', 'rg-form', ...children);
        node.addEventListener('submit', event => {
            event.preventDefault();
            onSubmit();
        });
        return node;
    }
    function submit(symbol, label) {
        const node = press('rr-button rr-primary', symbol, label, () => {});
        node.type = 'submit';
        return node;
    }

    // The tables
    function tableRow(table) {
        const game = findGame(table.kind);
        const free = game.seats[1] - table.seats.length;
        const names = table.seats.map(nameOf).join(', ');
        return el('article', 'rg-table', icon(game.icon), el('div', '', el('strong', '', game.name), el('p', '', table.game ? `Playing: ${names}` : `Waiting for more players: ${names}`)),
            press('rr-button', 'fa-eye', isIn(table) ? 'Go to your table' : `Watch ${game.name} ${table.n}`, redraw(() => { shown = table.n; })),
            ...(!seat && free > 0 ? [press('rr-button rr-primary', 'fa-chair', `Join ${game.name} ${table.n}`, () => play({ do: 'join', n: table.n }))] : []));
    }
    function lobby(tables) {
        return el('div', 'rg-lobby',
            ...(tables.length ? [el('h3', '', 'Open tables'), ...tables.map(tableRow)] : []),
            el('h3', '', 'Start a game'),
            el('div', 'rg-games', ...GAMES.map(game => {
                const node = el('button', 'rg-game', icon(game.icon), el('strong', '', game.name), el('span', '', game.about));
                node.type = 'button';
                node.dataset.key = game.id;
                node.disabled = Boolean(seat);
                node.addEventListener('click', () => play({ do: 'open', kind: game.id }));
                return node;
            })),
            el('p', 'rr-hint', seat ? 'Get up from your table before you start another game.' : 'While you sit at a table, the story goes on without you. Get up to join in again.'));
    }

    // Chess
    function move(table, from, to, promote) {
        picked = -1;
        promoting = null;
        play({ do: 'act', n: table.n, act: 'move', from, to, ...(promote ? { promote } : {}) });
        draw();
    }
    function board(table, position, mine) {
        const { game } = table;
        const flipped = game.black === youId;
        const moves = mine ? legalMoves(position) : [];
        const targets = moves.filter(({ from }) => from === picked);
        const checked = isCheck(position) ? position.board.indexOf(position.white ? 'K' : 'k') : -1;
        const node = el('div', 'rg-board');
        node.setAttribute('role', 'group');
        node.setAttribute('aria-label', 'Chess board');
        for (let index = 0; index < 64; index++) {
            const square = flipped ? 63 - index : index;
            const piece = position.board[square];
            const isWhite = piece && piece === piece.toUpperCase();
            const kind = PIECES[piece.toLowerCase()];
            const target = targets.find(({ to }) => to === square);
            const cell = el('button', `rg-square${((square >> 3) + square) % 2 ? ' rg-dark' : ''}`, ...(piece ? [el('i', `fa-solid fa-chess-${kind} ${isWhite ? 'rg-white' : 'rg-black'}`)] : []));
            cell.type = 'button';
            cell.dataset.key = `square ${square}`;
            cell.tabIndex = square === cursor ? 0 : -1;
            cell.setAttribute('aria-label', `${squareName(square)}${piece ? `, ${isWhite ? 'white' : 'black'} ${kind}` : ''}${target ? ', can move here' : ''}`);
            cell.classList.toggle('rg-picked', square === picked);
            cell.classList.toggle('rg-target', Boolean(target));
            cell.classList.toggle('rg-last', square === game.last?.from || square === game.last?.to);
            cell.classList.toggle('rg-check', square === checked);
            cell.addEventListener('focus', () => { cursor = square; });
            cell.addEventListener('click', () => {
                cursor = square;
                if (target?.promote) promoting = { from: picked, to: square };
                else if (target) {
                    move(table, picked, square);
                    return;
                } else {
                    picked = square !== picked && moves.some(({ from }) => from === square) ? square : -1;
                    promoting = null;
                }
                draw();
            });
            node.append(cell);
        }
        node.addEventListener('keydown', event => {
            const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
            if (!step) return;
            event.preventDefault();
            const sign = flipped ? -1 : 1;
            const row = (cursor >> 3) + step[0] * sign;
            const column = (cursor & 7) + step[1] * sign;
            if (row < 0 || row > 7 || column < 0 || column > 7) return;
            node.querySelector('[tabindex="0"]').tabIndex = -1;
            const next = node.querySelector(`[data-key="square ${row * 8 + column}"]`);
            next.tabIndex = 0;
            next.focus();
        });
        return node;
    }
    function chess(table) {
        const { game } = table;
        if (game.fen !== fen) {
            fen = game.fen;
            picked = -1;
            promoting = null;
        }
        const position = readFen(game.fen);
        const turn = position.white ? game.white : game.black;
        const mine = !game.end && turn === youId;
        const side = (id, color) => el('p', `rg-side${!game.end && turn === id ? ' rg-now' : ''}`, face(id), el('strong', '', nameOf(id)), el('span', '', color));
        const words = game.end ? `${ENDS[game.end]}${game.winner ? ` ${game.winner === youId ? 'You win' : `${nameOf(game.winner)} wins`}.` : ''}` : `${mine ? 'Your move' : `${nameOf(turn)} to move`}${isCheck(position) ? ', in check' : ''}.`;
        const tools = [];
        if (isIn(table) && game.end) tools.push(act(table, 'rr-button rr-primary', 'fa-rotate', 'Play again', () => ({ act: 'again' })));
        else if (isIn(table)) {
            if (game.offer && game.offer !== youId) {
                tools.push(el('p', '', `${nameOf(game.offer)} offers a draw.`), act(table, 'rr-button rr-primary', 'fa-handshake', 'Accept the draw', () => ({ act: 'draw' })), act(table, 'rr-button', 'fa-xmark', 'Play on', () => ({ act: 'refuse' })));
            } else tools.push(game.offer ? el('p', '', 'You offered a draw.') : act(table, 'rr-button', 'fa-handshake', 'Offer a draw', () => ({ act: 'draw' })));
            tools.push(press('rr-button', 'fa-flag', 'Resign', () => {
                const ask = dialog(box, 'Resign this game?', el('p', '', 'The other player wins.'), el('div', 'rs-choices', button('rr-button rr-primary', 'fa-flag', 'Resign', () => {
                    ask.close();
                    play({ do: 'act', n: table.n, act: 'resign' });
                }), button('rr-button', 'fa-xmark', 'Play on', () => ask.close())));
            }));
        }
        const rows = [];
        for (let index = 0; index < game.moves.length; index += 2) rows.push(el('li', '', el('span', '', game.moves[index]), el('span', '', game.moves[index + 1] ?? '')));
        const moves = el('ol', 'rg-moves', ...rows);
        const choose = promoting ? [el('div', 'rg-promote', el('p', '', 'Turn the pawn into:'), ...['q', 'r', 'b', 'n'].map(kind => press('rr-button', `fa-chess-${PIECES[kind]}`, PIECES[kind], () => move(table, promoting.from, promoting.to, kind))))] : [];
        const top = game.black === youId ? [side(game.white, 'White'), side(game.black, 'Black')] : [side(game.black, 'Black'), side(game.white, 'White')];
        return el('div', 'rg-chess', board(table, position, mine), el('div', 'rg-notes', top[0], el('p', 'rg-words', words), ...choose, el('div', 'rg-tools', ...tools), moves, top[1]));
    }

    // Would you rather
    function rather(table) {
        const { game } = table;
        const canPick = isIn(table) && !game.open;
        const cards = game.choices.map((words, index) => {
            const option = String(index);
            const fans = Object.keys(game.picks).filter(id => game.picks[id] === option);
            const card = el('button', 'rg-choice', el('span', '', words), el('div', 'rg-fans', ...(game.open ? fans.map(id => el('span', '', face(id), nameOf(id))) : [])));
            card.type = 'button';
            card.dataset.key = `choice ${option}`;
            card.disabled = !canPick;
            card.setAttribute('aria-pressed', String(game.picks[youId] === option));
            card.addEventListener('click', () => play({ do: 'act', n: table.n, act: 'pick', option }));
            return card;
        });
        const waiting = table.seats.filter(id => !game.picked.includes(id) && !playerOf(id)?.away).map(id => (id === youId ? 'you' : nameOf(id)));
        const canChange = isIn(table) && (game.open || !game.picked.length);
        const own = writing && canChange ? [form(() => {
            const [a, b] = ['a', 'b'].map(key => (drafts.get(key) ?? '').trim());
            if (!a || !b) return;
            take('a', 'b');
            writing = false;
            play({ do: 'act', n: table.n, act: 'own', a, b });
        }, field('a', 'Would you rather...', 140), field('b', '...or', 140), submit('fa-paper-plane', 'Ask it'))] : [];
        return el('div', 'rg-rather', ...(game.by ? [el('h3', '', game.by === youId ? 'You ask' : `${nameOf(game.by)} asks`)] : []),
            el('div', 'rg-choices', cards[0], el('b', '', 'or'), cards[1]),
            el('p', 'rg-words', game.open ? '' : `Picks stay secret until everyone has one. Waiting for ${waiting.join(', ') || 'more players'}.`), ...own,
            ...(canChange ? [el('div', 'rg-tools', act(table, 'rr-button rr-primary', 'fa-forward', 'Next question', () => ({ act: 'next' })), press('rr-button', 'fa-pen', writing ? 'Close' : 'Write your own', redraw(() => { writing = !writing; })))] : []));
    }

    // Truth or dare, and what happens after the bottle stopped
    function task(table) {
        const { game } = table;
        const mine = game.who === youId;
        const kind = { truth: 'Truth', dare: 'Dare', bottle: 'The bottle chose' }[game.kind];
        const nodes = [el('div', 'rg-card', el('small', '', `${kind}${mine ? ' for you' : `: ${nameOf(game.who)}`}`), el('p', '', game.card), ...(game.by ? [el('small', '', `Written by ${game.by === youId ? 'you' : nameOf(game.by)}`)] : []))];
        if (game.step === 'done') {
            nodes.push(el('p', 'rg-words', game.skipped ? `${nameOf(game.who)} skipped it.` : game.answer ? '' : `${nameOf(game.who)} did it.`), ...(game.answer ? [el('blockquote', 'rg-answer', el('strong', '', `${nameOf(game.who)}: `), game.answer)] : []));
            if (isIn(table)) nodes.push(el('div', 'rg-tools', act(table, 'rr-button rr-primary', 'fa-forward', 'Next turn', () => ({ act: 'next' }))));
        } else if (mine) {
            nodes.push(form(() => play({ do: 'act', n: table.n, act: 'answer', text: take('answer')[0] }), field('answer', game.kind === 'truth' ? 'Your answer' : 'What you did or say (can stay empty)', 300), submit('fa-check', 'Done')),
                el('div', 'rg-tools', act(table, 'rr-button', 'fa-forward', 'Skip it', () => ({ act: 'skip' }))));
        } else {
            nodes.push(el('p', 'rg-words', `Waiting for ${nameOf(game.who)}.`));
            if (isIn(table)) {
                if (writing) {
                    nodes.push(form(() => {
                        const [text] = take('ask');
                        writing = false;
                        play({ do: 'act', n: table.n, act: 'ask', text });
                        draw();
                    }, field('ask', `Your own card for ${nameOf(game.who)}`, 300), submit('fa-paper-plane', 'Use it')));
                }
                nodes.push(el('div', 'rg-tools', press('rr-button', 'fa-pen', writing ? 'Close' : 'Write your own', redraw(() => { writing = !writing; })), ...stuck(table, game.who)));
            }
        }
        return nodes;
    }
    // Someone who is away does not hold up the game.
    const stuck = (table, id) => (isIn(table) && playerOf(id)?.away ? [act(table, 'rr-button', 'fa-forward', `Go on without ${nameOf(id)}`, () => ({ act: 'next' }))] : []);
    function tally({ seats, game }) {
        const rows = seats.filter(id => game.tally[id]).map(id => el('li', '', el('strong', '', nameOf(id)), ` ${game.tally[id].done} done, ${game.tally[id].skipped} skipped`));
        return rows.length ? [el('ul', 'rg-tally', ...rows)] : [];
    }
    function dare(table) {
        const { game } = table;
        const isYou = game.turn === youId;
        return el('div', 'rg-dare', ...(game.step === 'choose' ? [el('h3', '', `${isYou ? 'Your turn' : `${nameOf(game.turn)} is choosing`}`),
            ...(isYou ? [el('div', 'rg-pair', act(table, 'rg-pick', 'fa-comment-dots', 'Truth', () => ({ act: 'choose', option: 'truth' })), act(table, 'rg-pick', 'fa-fire', 'Dare', () => ({ act: 'choose', option: 'dare' })))] : []),
            el('div', 'rg-tools', ...stuck(table, game.turn))] : task(table)), ...tally(table));
    }

    const bottleNode = el('div', 'rg-bottle');
    bottleNode.innerHTML = BOTTLE;
    function bottle(table) {
        const { seats, game } = table;
        const key = `${table.n} ${game.spins}`;
        const at = seats.indexOf(game.who);
        if (spun !== key) {
            const isNew = spun?.split(' ')[0] === String(table.n);
            spun = key;
            if (at >= 0) {
                const from = angle;
                const goal = at * 360 / seats.length;
                const isStill = !isNew || matchMedia('(prefers-reduced-motion: reduce)').matches;
                angle = isStill ? goal : from + 1440 + ((goal - from) % 360 + 360) % 360;
                clearTimeout(spinTimer);
                spinTimer = 0;
                if (!isStill) {
                    bottleNode.animate([{ rotate: `${from}deg` }, { rotate: `${angle}deg` }], { duration: SPIN_MS, easing: 'cubic-bezier(0.12, 0.7, 0.15, 1)' });
                    // The spin starts while drawing, so the shape does not know about it and has to be forgotten.
                    spinTimer = setTimeout(redraw(() => {
                        spinTimer = 0;
                        shape = '';
                    }), SPIN_MS);
                }
            }
        }
        bottleNode.style.rotate = `${angle}deg`;
        const ring = el('div', 'rg-ring', bottleNode, ...seats.map((id, index) => {
            const turn = index * 2 * Math.PI / seats.length;
            const node = el('div', `rg-place${!spinTimer && id === game.who ? ' rg-chosen' : ''}${game.step === 'spin' && id === game.turn ? ' rg-now' : ''}`, face(id), el('span', '', nameOf(id)));
            node.style.left = `${50 + 39 * Math.sin(turn)}%`;
            node.style.top = `${50 - 39 * Math.cos(turn)}%`;
            return node;
        }));
        const isYou = game.turn === youId;
        const below = spinTimer ? [el('p', 'rg-words', 'It spins...')] : game.step === 'spin'
            ? [el('p', 'rg-words', `${is(game.turn)} next to spin.`), el('div', 'rg-tools', ...(isYou ? [act(table, 'rr-button rr-primary', 'fa-rotate', 'Spin the bottle', () => ({ act: 'spin' }))] : []), ...stuck(table, game.turn))]
            : task(table);
        return el('div', 'rg-spin', ring, el('div', 'rg-dare', ...below, ...(spinTimer ? [] : tally(table))));
    }

    const STAGES = { chess, rather, dare, bottle };
    function stage(table) {
        const game = findGame(table.kind);
        const free = game.seats[1] - table.seats.length;
        const missing = game.seats[0] - table.seats.length;
        return el('div', 'rg-stage',
            el('div', 'rg-stage-top', press('rr-button', 'fa-arrow-left', 'All games', redraw(() => { shown = 0; })), el('h3', '', game.name),
                el('p', '', table.seats.map(id => `${nameOf(id)}${playerOf(id)?.away ? ' (away)' : ''}`).join(', ')),
                ...(isIn(table) ? [press('rr-button', 'fa-person-walking-arrow-right', 'Get up', () => play({ do: 'leave' }))] : !seat && free > 0 ? [press('rr-button rr-primary', 'fa-chair', 'Join', () => play({ do: 'join', n: table.n }))] : [])),
            ...(table.note ? [el('p', 'rg-words', table.note)] : []),
            table.game ? STAGES[table.kind](table) : el('div', 'rg-empty', icon(game.icon), el('p', '', missing > 1 ? `${missing} more players are needed.` : 'One more player is needed. Your friends see this table under Games.')));
    }

    function draw() {
        if (!box) return;
        const tables = story.tables();
        const mine = tables.find(isIn);
        if (mine && mine.n !== seat) {
            shown = mine.n;
            writing = false;
        }
        seat = mine?.n ?? 0;
        const table = tables.find(({ n }) => n === shown);
        if (!table) shown = 0;
        const next = JSON.stringify([tables, shown, picked, promoting, writing, spinTimer, players.map(({ id, name, away, avatar }) => [id, name, away, avatar?.length])]);
        if (next === shape) return;
        shape = next;
        const { activeElement } = document;
        const held = body.contains(activeElement) ? activeElement.dataset.key : '';
        const caret = held && activeElement.tagName === 'INPUT' ? activeElement.selectionStart : null;
        const { scrollTop } = body;
        body.replaceChildren(table ? stage(table) : lobby(tables));
        body.scrollTop = scrollTop;
        const moves = body.querySelector('.rg-moves');
        if (moves) moves.scrollTop = moves.scrollHeight;
        if (!held) return;
        const again = body.querySelector(`[data-key=${JSON.stringify(held)}]`);
        again?.focus({ preventScroll: true });
        if (again && caret !== null) again.setSelectionRange(caret, caret);
    }

    return {
        open() {
            if (box) return;
            body = el('div', 'rg-body');
            const close = button('rr-icon', 'fa-xmark', 'Back to the story', () => box.close());
            const top = el('header', 'rg-top', icon('fa-dice'), el('h2', '', 'Side games'), close);
            box = el('dialog', 'rg-root', top, body);
            box.setAttribute('aria-label', 'Side games');
            if (talk) close.before(createChat(box, { talk, players, youId }, { buttonClass: 'rr-button', isRead: true }).toggle);
            const own = box;
            box.addEventListener('close', event => {
                if (event.target !== own) return;
                own.remove();
                if (box === own) box = null;
            });
            shape = '';
            shown = story.tables().find(isIn)?.n ?? 0;
            parent.append(box);
            box.showModal();
            draw();
        },
        // Closes itself when the host turns the games off.
        update() {
            if (!story.hasGames()) box?.close();
            else draw();
        },
        close() {
            clearTimeout(spinTimer);
            box?.close();
        },
    };
}
