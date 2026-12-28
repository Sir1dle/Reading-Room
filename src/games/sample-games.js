// The pretend friends of the sample story also play side games.
import { legalMoves, readFen } from './chess.js';
import { isYourMove } from './games-ui.js';
import { findGame } from './games.js';

const THINK_MS = 1300;
const SEATS = 3;
const ANSWERS = ['Only if nobody writes this down.', 'Honestly? Yes, and I would do it again.', 'I plead the crown.', 'Done. My dignity is gone.'];

const pick = items => items[Math.floor(Math.random() * items.length)];

function moveFor({ kind, game }) {
    if (kind === 'chess') return game.offer ? { act: 'refuse' } : { act: 'move', promote: 'q', ...pick(legalMoves(readFen(game.fen))) };
    if (kind === 'rather') return { act: 'pick', option: pick(['0', '1']) };
    if (game.step === 'choose') return { act: 'choose', option: pick(['truth', 'dare']) };
    if (game.step === 'spin') return { act: 'spin' };
    return Math.random() < 0.2 ? { act: 'skip' } : { act: 'answer', text: pick(ANSWERS) };
}

// They fill the table you sit at, and one of them stays in the story.
export function playSampleGames(story, friends, youId) {
    let timer = 0;

    function act() {
        timer = 0;
        for (const table of story.tables().filter(({ seats }) => seats.includes(youId))) {
            const wanted = Math.min(findGame(table.kind).seats[1], SEATS);
            const free = friends.find(({ id }) => !story.isOut(id));
            if (table.seats.length < wanted && free) {
                story.play(free.id, { do: 'join', n: table.n });
                return;
            }
            const next = friends.find(({ id }) => table.seats.includes(id) && isYourMove(story.tables(id).find(({ n }) => n === table.n), id));
            if (next) story.play(next.id, { do: 'act', n: table.n, ...moveFor(table) });
        }
        // Without you there is nothing left to play for.
        const alone = friends.find(({ id }) => story.isOut(id) && !story.isOut(youId));
        if (alone) story.play(alone.id, { do: 'leave' });
    }

    story.subscribe(() => { if (!timer) timer = setTimeout(act, THINK_MS); });
    return () => clearTimeout(timer);
}
