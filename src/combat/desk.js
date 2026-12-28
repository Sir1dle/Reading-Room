// A friend's way to pick moves: the same functions the host's own player has in picks.js, with every request sent to the host.
import { readPicking } from './wire.js';

export function createDesk({ send, signal }) {
    const listeners = new Set();
    let current = readPicking(null);
    let asked = 0;
    let count = 0;

    // Resolves once the host has dealt with the request, or when picking is over.
    function request(kind, value, round) {
        const number = ++count;
        send(kind, { ...value, number });
        return new Promise(resolve => {
            const check = () => {
                if (!signal.aborted && current.open && current.round === round && current.heard < number) return;
                listeners.delete(check);
                signal.removeEventListener('abort', check);
                resolve();
            };
            listeners.add(check);
            signal.addEventListener('abort', check);
            check();
        });
    }

    function forRound(round) {
        const ask = (kind, value = {}) => request(kind, value, round);
        return {
            view: () => (current.round === round ? current : { ...current, open: false }),
            watch(listener) {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
            pick: value => ask('pick', value),
            unpick: () => ask('unpick'),
            answer: value => ask('answer', value),
            write: text => ask('write', { text }),
        };
    }

    return {
        ...forRound(0),
        view: () => current,
        write: text => request('write', { text }, current.round),
        forRound,
        // Takes in what the host says. Returns the round when picking has just opened, and 0 otherwise.
        hear(raw) {
            current = readPicking(raw);
            // Someone who comes back starts counting where the host left off.
            count = Math.max(count, current.heard);
            const isNew = current.open && current.round !== asked;
            if (isNew) asked = current.round;
            [...listeners].forEach(listener => listener());
            return isNew ? current.round : 0;
        },
    };
}
