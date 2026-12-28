// A friend's screen in the host's Deltarune fight. It draws what the host sends and sends back what this player does.
import { dodge, timeAttacks } from './arena.js';
import { createChooser, judgeAt } from './choose.js';
import { describe, isUp } from './engine.js';
import { createFollower } from './follow.js';
import { aimedAt, playEvent, showHits } from './replay.js';
import { createScreen } from './screen.js';
import { readAccuracy, readBars, readEvent, readHits, readLines, readSpeeches, readWaves } from './wire.js';

const DODGE_SECONDS = 7;
// The host settles late bars sooner than this. It only matters when the connection drops.
const BAR_PATIENCE = 12;

// "source" is { players, people, youId, talk }. "send(kind, value)" reaches the host. "onEnd" hears that the fight is decided, "onClose" that the screen is gone.
export function openWatch(source, { send, onEnd, onClose }) {
    const { youId } = source;
    const closing = new AbortController();
    const { signal } = closing;
    const screen = createScreen(source, () => {
        closing.abort();
        endTheme();
        onClose();
    });
    // The bars or the dodging that the host is busy with right now.
    let bars = null;
    let turn = null;

    const { desk, enqueue, apply, getState, endTheme, start } = createFollower(source, {
        mode: 'deltarune', screen, buttonClass: 'rc-back', send, onEnd, signal,
        onNews() {
            turn?.end();
            bars?.end();
            turn = bars = null;
        },
    });
    const { pickShared } = createChooser({ screen, getState, judge: judgeAt(desk), signal });
    const you = () => getState().party.find(unit => unit.id === youId);

    async function showEvent(value) {
        const now = apply(value?.state);
        const event = readEvent(value?.event, now);
        if (event) await playEvent(screen, { event, lines: describe(event), state: now, signal });
        else screen.render(now);
    }

    async function showSpeech(value) {
        const lines = readLines(value?.lines);
        const speech = screen.speak(readSpeeches(value?.speeches, getState()));
        await screen.say(lines, 1300, speech.done);
        speech.end();
    }

    async function showBars(attackers, results) {
        const rows = attackers.map(({ id, team }) => ({ id, team, unit: getState().party.find(unit => unit.id === id) })).filter(row => row.unit);
        if (!rows.length) return;
        await timeAttacks(screen.openBars(), {
            attackers: rows.map(({ id, team, unit }) => ({ id, team, color: unit.color, image: screen.face(unit) })), surface: screen.root, signal,
            isMine: id => id === youId, results, patience: BAR_PATIENCE, onStop: (id, accuracy) => send('stop', { accuracy }), keepGoing: true,
        });
    }

    async function showDodge(value, own) {
        if (own.ended) return;
        if (own.raw) apply(own.raw);
        own.waves = readWaves(value?.waves, getState());
        own.started = true;
        screen.render(getState());
        screen.threaten(aimedAt(getState(), own.waves));
        screen.say([getState().round === 1 && you() && isUp(you()) ? 'Move the heart with the arrow keys, or drag anywhere.' : ''], 0);
        if (you() && isUp(you())) {
            await dodge(screen.arena, {
                waves: own.waves, seconds: DODGE_SECONDS, from: screen.locate(you()), spin: !screen.isCalm(), surface: screen.root, signal,
                over: () => own.ended || !you() || !isUp(you()),
                onHit: wave => send('hit', { index: wave.index }),
                onGraze: () => send('graze'),
                keepGoing: true,
            });
            send('dodged');
        }
        if (signal.aborted) return;
        if (!own.ended) {
            screen.threaten(null);
            screen.say(['Waiting for the others...'], 0);
            await own.done;
        }
        if (!signal.aborted) screen.threaten(null);
    }

    function openTurn() {
        const own = { ended: false, started: false, raw: null, waves: [] };
        own.done = new Promise(resolve => {
            own.end = () => {
                own.ended = true;
                resolve();
            };
        });
        signal.addEventListener('abort', own.end, { once: true });
        return own;
    }

    return start({
        state(value) {
            if (turn) {
                turn.raw = value;
                if (turn.started) screen.render(apply(value));
            } else {
                enqueue(() => screen.render(apply(value)));
            }
        },
        say: value => enqueue(() => { screen.say(readLines(value?.lines), 0); }),
        event: value => enqueue(() => showEvent(value)),
        speak: value => enqueue(() => showSpeech(value)),
        bars(value) {
            const attackers = readBars(value?.attackers);
            const results = new Map();
            enqueue(() => showBars(attackers, results));
            bars = { results, end: () => attackers.forEach(({ id }) => { if (!results.has(id)) results.set(id, 0); }) };
        },
        stopped(value) {
            const result = readAccuracy(value);
            if (result.id) bars?.results.set(result.id, result.accuracy);
        },
        dodge(value) {
            const own = openTurn();
            enqueue(() => showDodge(value, own));
            turn = own;
        },
        hits(value) {
            if (!turn) return;
            turn.raw = value?.state;
            if (!turn.started) return;
            const now = apply(value?.state);
            const { index, isFirst, results } = readHits(value, now);
            const wave = turn.waves.find(item => item.index === index);
            if (wave) showHits(screen, { wave, results, state: now, isFirst });
            else screen.render(now);
        },
        picking(value) {
            const round = desk.hear(value);
            if (round) enqueue(() => pickShared({ desk: desk.forRound(round), unitId: youId }));
        },
    });
}
