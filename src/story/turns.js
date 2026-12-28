// Decides whose turn it is and when the AI may reply.
export const ORDERS = [
    ['free', 'Everyone writes, then the AI', 'Post in any order. The AI replies once everyone is ready.'],
    ['round', 'Take turns', 'One player at a time, then the AI replies.'],
];

// "phase" is "writing" while players post and "replying" while the AI writes.
// Nobody waits for those who are "quiet", but they can still write.
export function createTurns(players, { order = 'free', isOut = () => false, isQuiet = () => false } = {}) {
    const listeners = new Set();
    const state = { order, phase: 'writing', ready: [], posted: [] };
    const emit = () => listeners.forEach(listener => listener(state));
    // Players who are away or in a side game do not hold up the others.
    const present = () => {
        const here = players.filter(player => !player.away && !isOut(player.id));
        const loud = here.filter(player => !isQuiet(player.id));
        return loud.length ? loud : here;
    };
    // In "take turns": the first player in seat order who is not done yet.
    const current = () => present().find(player => !state.ready.includes(player.id)) ?? null;

    function reset() {
        state.ready = [];
        state.posted = [];
    }

    return {
        state,
        current,
        subscribe(listener) {
            listeners.add(listener);
            listener(state);
            return () => listeners.delete(listener);
        },
        canPost: id => state.phase === 'writing' && !isOut(id) && (state.order === 'free' || isQuiet(id) || current()?.id === id),
        // A new message changes the scene, so the others get to look again before the AI replies.
        posted(id) {
            if (!state.posted.includes(id)) state.posted.push(id);
            if (state.order === 'free') state.ready = [];
            emit();
        },
        // Marks a player as done. In "take turns" this passes the turn on, with or without a message.
        toggleReady(id) {
            if (state.phase !== 'writing' || isOut(id)) return;
            if (state.order === 'round') {
                if (current()?.id !== id) return;
                state.ready.push(id);
            } else {
                state.ready = state.ready.includes(id) ? state.ready.filter(item => item !== id) : [...state.ready, id];
            }
            emit();
        },
        // The story so far was changed, so nobody counts as ready for it yet.
        lookAgain() {
            if (state.order === 'free') state.ready = [];
            emit();
        },
        waitingFor: () => present().filter(player => !state.ready.includes(player.id)),
        isEveryoneReady: () => present().length > 0 && present().every(player => state.ready.includes(player.id)),
        setOrder(next) {
            state.order = next;
            reset();
            emit();
        },
        setPhase(phase) {
            state.phase = phase;
            if (phase === 'writing') reset();
            emit();
        },
        // Someone joined, left, stepped away, or sat down at a side game or got up from it.
        refresh() {
            const ids = present().map(player => player.id);
            state.ready = state.ready.filter(id => ids.includes(id));
            emit();
        },
    };
}
