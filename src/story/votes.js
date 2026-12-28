// Counts the votes of the group. Only the host runs this. There is one vote at a time.
// Players who are away do not hold up the others, and neither do their votes count. Those in a side game may vote, but nobody waits for them.
export function createVotes(players, { random = Math.random, isOut = () => false } = {}) {
    const listeners = new Set();
    const state = { vote: null };
    let made = 0;
    let finish = null;

    const emit = () => listeners.forEach(listener => listener(state));
    const present = () => players.filter(({ id, away }) => !away && (state.vote?.voters ? state.vote.voters.includes(id) : !isOut(id) || state.vote?.votes[id]));

    function count() {
        const { options, votes } = state.vote;
        return options.map(({ id }) => present().filter(player => votes[player.id] === id).length);
    }

    function end(winner) {
        const done = finish;
        finish = null;
        state.vote = null;
        emit();
        done?.(winner);
    }

    // Ends as soon as nobody left could change the result.
    function check() {
        if (!state.vote) return;
        const { options, votes, fallback, voters } = state.vote;
        // With everyone in a side game there is nobody to decide, so it waits for them.
        if (!voters && !present().length) {
            emit();
            return;
        }
        const counts = count();
        const most = Math.max(...counts);
        const left = present().filter(player => !votes[player.id]).length;
        const first = options.filter((_, index) => counts[index] === most);
        if (most > present().length / 2) end(first[0].id);
        else if (left) emit();
        else end(first.length === 1 ? first[0].id : fallback ?? first[Math.floor(random() * first.length)].id);
    }

    return {
        state,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        // "options" are { id, text }. "voters" are the ids of those who may vote, or null for everyone.
        // "fallback" wins a tie, otherwise chance decides. Resolves with the winning id, or null when called off.
        start({ kind, title, about = '', options, by = '', fallback = null, voters = null }) {
            if (state.vote || options.length < 2) return Promise.resolve(null);
            return new Promise(resolve => {
                finish = resolve;
                state.vote = { n: ++made, kind, title, about, options, by, fallback, voters, votes: {} };
                emit();
            });
        },
        // "n" tells which vote was meant, so a late answer never counts for the next one.
        cast(id, n, option) {
            if (state.vote?.n !== n || !players.some(player => player.id === id) || (state.vote.voters && !state.vote.voters.includes(id)) || !state.vote.options.some(item => item.id === option)) return;
            state.vote.votes[id] = option;
            check();
        },
        // Someone joined, left or stepped away.
        refresh: check,
        cancel() { if (state.vote) end(null); },
        // Ends it with the votes there are. Without any, it is called off.
        close() {
            if (!state.vote) return;
            const counts = count();
            const most = Math.max(...counts);
            const first = state.vote.options.filter((_, index) => counts[index] === most);
            end(most ? first[Math.floor(random() * first.length)].id : null);
        },
    };
}
