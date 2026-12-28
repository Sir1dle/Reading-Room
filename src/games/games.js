// The side games. Only the host runs this: players say what they want to do and get back what they may see.
// Whoever sits at a table is out of the story for now, so the others do not wait for them.
import { cleanText } from '../net/clean.js';
import { list, text, whole } from '../reply.js';
import { describeMove, endOf, keyOf, legalMoves, play, readFen, START, writeFen } from './chess.js';
import { BOTTLE, DARES, RATHER, TRUTHS } from './decks.js';

// "seats" is the smallest and largest number of players.
export const GAMES = [
    { id: 'chess', name: 'Chess', icon: 'fa-chess-knight', seats: [2, 2], about: 'For two. Everyone else can watch.' },
    { id: 'rather', name: 'Would you rather', icon: 'fa-scale-balanced', seats: [2, 5], about: 'Everyone picks in secret, then you see who chose what.' },
    { id: 'dare', name: 'Truth or dare', icon: 'fa-masks-theater', seats: [2, 5], about: 'Take turns. The others can write their own question or dare for you.' },
    { id: 'bottle', name: 'Spin the bottle', icon: 'fa-wine-bottle', seats: [2, 5], about: 'Whoever it points at gets a task, and spins next.' },
];
export const findGame = id => GAMES.find(game => game.id === id);

const MAX_WORDS = 300;
const MAX_CHOICE = 140;
const MAX_MOVES = 600;

export function createGames(players, { onChange = () => {}, random = Math.random } = {}) {
    let tables = [];
    let made = 0;
    const decks = new Map();

    // Every card comes up once before any comes up again.
    function draw(deck) {
        if (!decks.get(deck)?.length) {
            const cards = [...deck];
            for (let index = cards.length - 1; index > 0; index--) {
                const other = Math.floor(random() * (index + 1));
                [cards[index], cards[other]] = [cards[other], cards[index]];
            }
            decks.set(deck, cards);
        }
        return decks.get(deck).pop();
    }

    const playerOf = id => players.find(player => player.id === id);
    const nameOf = id => playerOf(id)?.name ?? '';
    const isHere = id => Boolean(playerOf(id)) && !playerOf(id).away;
    const seatOf = id => tables.find(table => table.seats.includes(id));
    const after = ({ seats }, id) => {
        const from = Math.max(0, seats.indexOf(id));
        const order = [...seats.slice(from + 1), ...seats.slice(0, from + 1)];
        return order.find(isHere) ?? order[0];
    };

    const RULES = {
        chess: {
            start({ seats, last }) {
                // Colours change with every game.
                const white = last && seats.includes(last.black) ? last.black : seats[Math.floor(random() * 2)];
                const position = readFen(START);
                return { white, black: seats.find(id => id !== white), position, seen: [keyOf(position)], moves: [], last: null, end: '', winner: '', offer: '' };
            },
            acts: {
                move(id, { game }, { from, to, promote }) {
                    if (game.end || id !== (game.position.white ? game.white : game.black)) return;
                    const move = legalMoves(game.position).find(item => item.from === from && item.to === to && (!item.promote || item.promote === promote));
                    if (!move) return;
                    game.moves.push(describeMove(game.position, move));
                    game.position = play(game.position, move);
                    game.seen.push(keyOf(game.position));
                    game.last = { from, to };
                    if (game.offer !== id) game.offer = '';
                    game.end = game.moves.length >= MAX_MOVES ? 'quiet' : endOf(game.position, game.seen);
                    if (game.end === 'mate') game.winner = id;
                },
                resign(id, { game }) {
                    if (game.end) return;
                    game.end = 'resign';
                    game.winner = id === game.white ? game.black : game.white;
                },
                // The first one offers a draw, the other one agrees to it.
                draw(id, { game }) {
                    if (game.end) return;
                    if (game.offer && game.offer !== id) game.end = 'draw';
                    else game.offer = id;
                },
                refuse(id, { game }) { if (game.offer !== id) game.offer = ''; },
                again(id, table) {
                    if (!table.game.end) return;
                    table.last = table.game;
                    table.game = RULES.chess.start(table);
                },
            },
            left(table, id) {
                const { game } = table;
                if (game.moves.length && !game.end) table.note = `${nameOf(id) || 'Someone'} left, so ${nameOf(table.seats[0])} wins.`;
                table.game = null;
            },
            show: ({ game }) => ({ white: game.white, black: game.black, fen: writeFen(game.position), moves: game.moves, last: game.last, end: game.end, winner: game.winner, offer: game.offer }),
        },
        rather: {
            start: () => ({ choices: draw(RATHER), by: '', picks: {}, open: false }),
            acts: {
                pick(id, table, { option }) {
                    if (table.game.open || !['0', '1'].includes(option)) return;
                    table.game.picks[id] = option;
                    RULES.rather.look(table);
                },
                next(id, table) {
                    if (table.game.open || !Object.keys(table.game.picks).length) table.game = RULES.rather.start();
                },
                own(id, table, { a, b }) {
                    const choices = [cleanText(a, MAX_CHOICE), cleanText(b, MAX_CHOICE)];
                    if (choices.every(Boolean) && (table.game.open || !Object.keys(table.game.picks).length)) table.game = { choices, by: id, picks: {}, open: false };
                },
            },
            // Turns the picks over once everyone who is here has one.
            look({ seats, game }) {
                const here = seats.filter(isHere);
                if (!game.open && here.length > 1 && here.every(id => game.picks[id])) game.open = true;
            },
            left(table, id) {
                delete table.game.picks[id];
                RULES.rather.look(table);
            },
            show: ({ game }, id) => ({ choices: game.choices, by: game.by, open: game.open, picked: Object.keys(game.picks), picks: game.open ? game.picks : game.picks[id] ? { [id]: game.picks[id] } : {} }),
        },
        dare: {
            start: ({ seats }) => ({ turn: seats[Math.floor(random() * seats.length)], step: 'choose', spins: 0, who: '', kind: '', card: '', by: '', answer: '', skipped: false, tally: {} }),
            acts: {
                choose(id, { game }, { option }) {
                    if (game.step !== 'choose' || id !== game.turn || !['truth', 'dare'].includes(option)) return;
                    Object.assign(game, { step: 'do', who: id, kind: option, card: draw(option === 'truth' ? TRUTHS : DARES), by: '' });
                },
                ask(id, { game }, { text: words }) {
                    const card = cleanText(words, MAX_WORDS);
                    if (game.step === 'do' && id !== game.who && card) Object.assign(game, { card, by: id });
                },
                answer(id, { game }, { text: words }) {
                    if (game.step === 'do' && id === game.who) finish(game, cleanText(words, MAX_WORDS));
                },
                skip(id, { game }) { if (game.step === 'do' && id === game.who) finish(game, '', true); },
                next(id, table) {
                    const { game } = table;
                    if (game.step === 'done' || !isHere(game.who || game.turn)) table.game = { ...RULES.dare.start(table), turn: after(table, game.turn), tally: game.tally };
                },
            },
            left(table, id) {
                const { game } = table;
                if (id === game.turn) table.game = { ...RULES.dare.start(table), tally: game.tally };
            },
            show: ({ game }) => game,
        },
        bottle: {
            start: ({ seats }) => ({ turn: seats[Math.floor(random() * seats.length)], step: 'spin', spins: 0, who: '', kind: 'bottle', card: '', by: '', answer: '', skipped: false, tally: {} }),
            acts: {
                spin(id, { seats, game }) {
                    const others = seats.filter(seat => seat !== id && isHere(seat));
                    if (game.step !== 'spin' || id !== game.turn || !others.length) return;
                    const who = others[Math.floor(random() * others.length)];
                    Object.assign(game, { step: 'do', spins: game.spins + 1, who, card: draw(BOTTLE).replaceAll('{a}', nameOf(id)), by: '' });
                },
                ask: (id, table, wish) => RULES.dare.acts.ask(id, table, wish),
                answer: (id, table, wish) => RULES.dare.acts.answer(id, table, wish),
                skip: (id, table) => RULES.dare.acts.skip(id, table),
                next(id, table) {
                    const { game } = table;
                    const isStuck = !isHere(game.who || game.turn);
                    if (game.step !== 'done' && !isStuck) return;
                    const turn = game.step === 'done' && isHere(game.who) ? game.who : after(table, game.turn);
                    table.game = { ...RULES.bottle.start(table), turn, spins: game.spins, tally: game.tally };
                },
            },
            left(table, id) {
                const { game } = table;
                if (id === game.turn || id === game.who) table.game = { ...RULES.bottle.start(table), spins: game.spins, tally: game.tally };
            },
            show: ({ game }) => game,
        },
    };

    function finish(game, answer, skipped = false) {
        const known = game.tally[game.who] ?? { done: 0, skipped: 0 };
        game.tally[game.who] = skipped ? { ...known, skipped: known.skipped + 1 } : { ...known, done: known.done + 1 };
        Object.assign(game, { step: 'done', answer, skipped });
    }

    function sit(table, id) {
        table.seats.push(id);
        if (table.game || table.seats.length < findGame(table.kind).seats[0]) return;
        table.note = '';
        table.game = RULES[table.kind].start(table);
    }

    function stand(id) {
        const table = seatOf(id);
        if (!table) return;
        table.seats = table.seats.filter(seat => seat !== id);
        if (!table.seats.length) {
            tables = tables.filter(item => item !== table);
            return;
        }
        if (!table.game) return;
        RULES[table.kind].left(table, id);
        if (table.seats.length < findGame(table.kind).seats[0]) table.game = null;
    }

    const WISHES = {
        open(id, { kind }) {
            if (seatOf(id) || !findGame(kind)) return;
            const table = { n: ++made, kind, seats: [], note: '', last: null, game: null };
            tables.push(table);
            sit(table, id);
        },
        join(id, { n }) {
            const table = tables.find(item => item.n === n);
            if (table && !seatOf(id) && table.seats.length < findGame(table.kind).seats[1]) sit(table, id);
        },
        leave: id => stand(id),
        act(id, wish) {
            const table = seatOf(id);
            const { acts } = RULES[table?.kind] ?? {};
            if (table?.game && table.n === wish.n && Object.hasOwn(acts, wish.act)) acts[wish.act](id, table, wish);
        },
    };

    return {
        isOut: id => Boolean(seatOf(id)),
        // "wish" is { do: "open" | "join" | "leave" | "act", ... } and may come from a friend, so nothing in it is trusted.
        wish(id, wish) {
            if (!playerOf(id) || !Object.hasOwn(WISHES, wish?.do)) return;
            WISHES[wish.do](id, wish);
            onChange();
        },
        view: id => tables.map(table => ({ n: table.n, kind: table.kind, seats: [...table.seats], note: table.note, game: table.game && structuredClone(RULES[table.kind].show(table, id)) })),
        // Someone joined, left or stepped away.
        refresh() {
            tables.flatMap(table => table.seats).filter(id => !playerOf(id)).forEach(stand);
            tables.filter(table => table.game && table.kind === 'rather').forEach(RULES.rather.look);
        },
        clear() { tables = []; },
    };
}

const id = value => cleanText(value, 40);
const ids = value => list(value).slice(0, 5).map(id).filter(Boolean);
const square = value => whole(value, 0, 63, 0);
const byId = (value, read) => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {}).slice(0, 10).map(([key, item]) => [id(key), read(item)]));
const oneOf = (value, options) => (options.includes(value) ? value : options[0]);

function readTask(raw) {
    return {
        turn: id(raw.turn), step: oneOf(raw.step, ['choose', 'spin', 'do', 'done']), spins: whole(raw.spins, 0, 99999, 0), who: id(raw.who), kind: oneOf(raw.kind, ['', 'truth', 'dare', 'bottle']),
        card: text(raw.card, MAX_WORDS), by: id(raw.by), answer: text(raw.answer, MAX_WORDS), skipped: raw.skipped === true,
        tally: byId(raw.tally, item => ({ done: whole(item?.done, 0, 9999, 0), skipped: whole(item?.skipped, 0, 9999, 0) })),
    };
}
const READ = {
    chess: raw => (readFen(raw.fen) ? {
        white: id(raw.white), black: id(raw.black), fen: raw.fen, moves: list(raw.moves).slice(0, MAX_MOVES).map(move => text(move, 12)),
        last: raw.last ? { from: square(raw.last.from), to: square(raw.last.to) } : null,
        end: oneOf(raw.end, ['', 'mate', 'stalemate', 'material', 'quiet', 'repeat', 'resign', 'draw']), winner: id(raw.winner), offer: id(raw.offer),
    } : null),
    rather: raw => ({ choices: [0, 1].map(index => text(list(raw.choices)[index], MAX_CHOICE)), by: id(raw.by), open: raw.open === true, picked: ids(raw.picked), picks: byId(raw.picks, item => oneOf(item, ['0', '1'])) }),
    dare: readTask,
    bottle: readTask,
};

// Runs at a friend, on what the host sent.
export const readTables = value => list(value).slice(0, 5).filter(table => findGame(table?.kind)).map(({ n, kind, seats, note, game }) => ({
    n: whole(n, 1, 99999, 1), kind, seats: ids(seats), note: text(note, 200), game: game && typeof game === 'object' ? READ[kind](game) : null,
}));
