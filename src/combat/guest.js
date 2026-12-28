// A friend's place in the host's fights: opens the right screen when one starts, and lets the player leave and come back.
import { openClassicWatch } from './classic/watch.js';
import { openWatch } from './watch.js';

const SCREENS = { deltarune: openWatch, classic: openClassicWatch };

// "source" is { players, people, youId, talk }. "send" carries a message of the fight to the host.
export function createGuest(source, { send, onChange }) {
    let mode = '';
    let current = null;
    let decided = false;

    const tell = (kind, value) => send({ kind, value });

    function open() {
        if (!mode || current) return;
        const own = {};
        current = own;
        own.screen = SCREENS[mode](source, {
            send: tell,
            onEnd() {
                if (current === own) decided = true;
            },
            onClose() {
                // The screen of an earlier fight can still be closing when the next one opens.
                if (current !== own) return;
                current = null;
                if (mode) tell('leave');
                onChange();
            },
        });
        onChange();
    }

    function close() {
        const old = current;
        current = null;
        old?.screen.close();
    }

    return {
        open,
        isIn: () => Boolean(mode),
        canReturn: () => Boolean(mode && !current && !decided),
        hear(message) {
            const kind = typeof message?.kind === 'string' ? message.kind : '';
            if (kind === 'start') {
                if (!Object.hasOwn(SCREENS, message.value?.mode)) return;
                close();
                mode = message.value.mode;
                decided = false;
                open();
            } else if (kind === 'over') {
                mode = '';
                if (!decided) current?.screen.stop('The host ended it early.');
                onChange();
            } else {
                current?.screen.hear(kind, message?.value);
            }
        },
        close() {
            mode = '';
            close();
        },
    };
}
