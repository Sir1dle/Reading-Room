// Time skip: everyone writes how much time should pass, the group votes on it, and then each player tells what they did in between.
// Only the host runs this. Friends get what view() returns.
import { cleanText } from '../net/clean.js';
import { list, whole } from '../reply.js';

export const UNITS = [['hour', 'hours'], ['day', 'days'], ['week', 'weeks'], ['month', 'months'], ['year', 'years'], ['decade', 'decades'], ['century', 'centuries'], ['millennium', 'millennia'], ['eon', 'eons']];
export const MAX_COUNT = 9999;
export const MAX_TOLD = 2000;
const STAY = 'stay';
const STAGES = ['amount', 'vote', 'tell', 'passing'];

// Puts an amount into words, or returns nothing when it makes no sense.
export function describeTime({ count, unit } = {}) {
    const names = UNITS.find(([, many]) => many === unit);
    const number = Number(count);
    if (!names || !Number.isInteger(number) || number < 1 || number > MAX_COUNT) return '';
    return `${number} ${names[number === 1 ? 0 : 1]}`;
}

// "votes" counts the vote on the amounts. "onDone" gets the time and what everyone told, in seat order.
export function createSkip({ players, votes, isOut, isDead, onChange, onDone }) {
    let skip = null;

    const present = () => players.filter(player => !player.away && !isOut(player.id));
    // The dead have nothing to tell about the time after.
    const tellers = () => present().filter(player => !isDead(player.id));

    function clear() {
        if (!skip) return;
        skip = null;
        votes.cancel();
        onChange();
    }

    function choose(time) {
        if (time === STAY) {
            clear();
            return;
        }
        Object.assign(skip, { stage: 'tell', time });
        check();
    }

    function putToVote(choices) {
        const mine = skip;
        skip.stage = 'vote';
        const options = [...choices.filter(choice => choice !== STAY).map((text, index) => ({ id: `time${index}`, text })), { id: STAY, text: 'Stay in the moment' }];
        votes.start({ kind: 'skip', title: 'How much time passes?', about: 'Afterwards everyone tells what they did in between.', by: skip.by, options }).then(winner => {
            if (skip !== mine) return;
            if (winner) choose(winner === STAY ? STAY : options.find(({ id }) => id === winner).text);
            else clear();
        });
        onChange();
    }

    function finish() {
        skip.stage = 'passing';
        const told = players.filter(({ id }) => skip.told.get(id)).map(player => ({ player, text: skip.told.get(player.id) }));
        onDone(skip.time, told);
    }

    // Goes on as soon as nobody is left to wait for.
    function check() {
        if (!skip) return;
        if (skip.stage === 'amount' && present().length && present().every(({ id }) => skip.amounts.has(id))) {
            const choices = [...new Set(skip.amounts.values())];
            if (choices.length === 1) choose(choices[0]);
            else putToVote(choices);
            return;
        }
        if (skip.stage === 'tell' && tellers().every(({ id }) => skip.told.has(id))) finish();
        onChange();
    }

    return {
        clear,
        // Goes on without those who have not told anything yet. Returns whether time is passing now.
        hurry() {
            if (skip?.stage === 'tell') finish();
            return skip?.stage === 'passing';
        },
        refresh: check,
        view: () => skip && { stage: skip.stage, by: skip.by, time: skip.time, amounts: Object.fromEntries(skip.amounts), told: [...skip.told.keys()] },
        // "wish" is { do, count, unit, text }. "canBegin" is whether a skip may start right now.
        wish(id, wish, canBegin) {
            const player = players.find(item => item.id === id);
            if (!player || player.away || isOut(id)) return;
            if (wish.do === 'stop') {
                if (skip && skip.stage !== 'passing' && (player.host || skip.by === id)) clear();
                return;
            }
            if (wish.do === 'tell') {
                if (skip?.stage !== 'tell' || skip.told.has(id) || isDead(id)) return;
                skip.told.set(id, String(wish.text ?? '').trim().slice(0, MAX_TOLD));
                check();
                return;
            }
            const time = wish.do === STAY ? STAY : wish.do === 'amount' ? describeTime(wish) : '';
            if (!time) return;
            if (!skip) {
                if (time === STAY || !canBegin) return;
                skip = { stage: 'amount', by: id, time: '', amounts: new Map(), told: new Map() };
            }
            if (skip.stage !== 'amount') return;
            skip.amounts.set(id, time);
            check();
        },
    };
}

// Runs at a friend.
export function cleanSkip(raw) {
    if (!raw || !STAGES.includes(raw.stage)) return null;
    const amounts = Object.entries(raw.amounts ?? {}).slice(0, 10).map(([id, time]) => [cleanText(id, 40), cleanText(time, 40)]);
    return { stage: raw.stage, by: cleanText(raw.by, 40), time: cleanText(raw.time, 40), amounts: Object.fromEntries(amounts), told: list(raw.told).slice(0, 10).map(id => cleanText(id, 40)) };
}

export const readSkipWish = raw => ({ do: cleanText(raw?.do, 10), count: whole(raw?.count, 0, MAX_COUNT, 0), unit: cleanText(raw?.unit, 20) });

export const skipMessage = (time, text) => `*What I did in between, over ${time}:*\n\n${text}`;

export const skipNote = ({ skip }) => (skip ? `[The players agreed to skip time. ${skip} go by between your last reply and this one.
What each of them did in that time is in their own last message, and it is true. Whoever wrote nothing about it lived on quietly, so do not invent anything for them.
Begin after the skip. Show where they are now and what so much time did to places, people, wounds, plans and dangers. Let what they did have consequences, and change the date to fit. End where all of them can act.]` : '');
