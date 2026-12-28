// A friend's screen in the host's turn-based fight. It draws what the host sends and sends back what this player does.
import { createFollower } from '../follow.js';
import { readEvent, readLines } from '../wire.js';
import { pickShared } from './choose.js';
import { describe } from './engine.js';
import { createClassicScreen } from './screen.js';

// "source" is { players, people, youId, talk }. "send(kind, value)" reaches the host. "onEnd" hears that the fight is decided, "onClose" that the screen is gone.
export function openClassicWatch(source, { send, onEnd, onClose }) {
    const closing = new AbortController();
    const { signal } = closing;
    const screen = createClassicScreen(source, {
        onClose() {
            closing.abort();
            endTheme();
            onClose();
        },
    });
    const { desk, enqueue, apply, isBehind, endTheme, start } = createFollower(source, { mode: 'classic', screen, buttonClass: 'rc-small', send, onEnd, signal });
    let logged = 0;

    async function showEvent(value) {
        const now = apply(value?.state);
        const event = readEvent(value?.event, now);
        if (now.round !== logged) screen.write([`Round ${now.round}`], 'rc-log-round');
        logged = now.round;
        if (!event) {
            screen.render(now);
            return;
        }
        await screen.show(event, now, isBehind());
        if (!signal.aborted) screen.write(describe(event));
    }

    return start({
        event: value => enqueue(() => showEvent(value)),
        say: value => enqueue(() => {
            screen.announce('');
            screen.play(readLines(value?.lines).join(' '));
        }),
        story: value => enqueue(() => screen.tell(readLines([value?.text]).join(''))),
        log: value => enqueue(() => {
            const lines = readLines(value?.lines);
            screen.announce(lines.join(' '));
            screen.write(lines);
        }),
        picking(value) {
            const round = desk.hear(value);
            if (round) enqueue(() => pickShared({ screen, desk: desk.forRound(round), signal }));
        },
    });
}
