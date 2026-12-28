// The host's side of a shared fight: who takes part, who is looking at it right now, and waiting for their answers.
// "channel" is { players(), send(value, id), onMessage(listener), onPlayers(listener), isBusy?(id), isDead?(id) } and only carries messages of the fight.
export const friendsFor = (channel, youId) => channel.players().filter(({ id, away }) => id !== youId && !away && !channel.isBusy?.(id));

export function createTable({ channel, mode, youId }) {
    // Whoever is here and not busy when the fight starts takes part. "open" tells whether their fight screen is showing.
    const friends = new Map(friendsFor(channel, youId).map(player => [player.id, { open: false, away: false }]));
    // The fight runs at the host, so a host whose character is dead stays and watches.
    const watches = Boolean(channel.isDead?.(youId));
    const kept = new Map();
    const hearers = new Map();
    const watchers = new Set();
    let closed = false;

    const inRoom = id => channel.players().find(player => player.id === id);
    const changed = () => [...watchers].forEach(watcher => watcher());
    const isHere = id => id === youId || Boolean(friends.get(id)?.open && inRoom(id) && !inRoom(id).away);

    function send(kind, value, id = '') {
        if (closed) return;
        for (const friend of id ? [id] : friends.keys()) if (isHere(friend)) channel.send({ kind, value }, friend);
    }

    // For what someone who comes back has to see again. "make" gets the friend's id, because not everyone may see the same.
    function keep(kind, make) {
        kept.set(kind, make);
        for (const id of friends.keys()) send(kind, make(id), id);
    }

    const tellKept = id => kept.forEach((make, kind) => send(kind, make(id), id));

    // Nothing is sent to someone whose connection dropped, so they are told where things stand once it is back.
    function checkPlayers() {
        for (const [id, friend] of friends) {
            const away = Boolean(inRoom(id)?.away);
            const isBack = friend.away && !away;
            friend.away = away;
            if (isBack && friend.open) tellKept(id);
        }
        changed();
    }

    const stops = [
        channel.onMessage((who, message) => {
            const friend = friends.get(who.id);
            if (!friend || closed) return;
            if (message?.kind === 'enter') {
                friend.open = true;
                friend.came = true;
                tellKept(who.id);
                changed();
            } else if (message?.kind === 'leave') {
                friend.open = false;
                changed();
            } else if (hearers.has(message?.kind)) {
                hearers.get(message.kind)(who.id, message.value);
                changed();
            }
        }),
        channel.onPlayers(checkPlayers),
    ];
    friends.forEach((_, id) => channel.send({ kind: 'start', value: { mode } }, id));

    return {
        send, keep, isHere, changed,
        // Their screen is still opening. Whoever left the fight is not on the way anymore.
        isComing: id => Boolean(friends.has(id) && !friends.get(id).came && inRoom(id) && !inRoom(id).away),
        forget: kind => kept.delete(kind),
        ids: () => [...(watches ? [] : [youId]), ...friends.keys()],
        // Friends who left the room for good since the last time this was asked.
        takeGone() {
            const gone = [...friends.keys()].filter(id => !inRoom(id));
            gone.forEach(id => friends.delete(id));
            return gone;
        },
        // One listener per kind of message. Returns a function that stops listening.
        on(kind, listener) {
            hearers.set(kind, listener);
            return () => { if (hearers.get(kind) === listener) hearers.delete(kind); };
        },
        // Resolves once "isDone" is true. It is asked again whenever someone answers, comes or goes.
        until(isDone, signal) {
            return new Promise(resolve => {
                const check = () => {
                    if (!signal.aborted && !closed && !isDone()) return;
                    watchers.delete(check);
                    signal.removeEventListener('abort', check);
                    resolve();
                };
                watchers.add(check);
                signal.addEventListener('abort', check);
                check();
            });
        },
        close() {
            if (closed) return;
            friends.forEach((_, id) => { if (inRoom(id)) channel.send({ kind: 'over' }, id); });
            closed = true;
            stops.forEach(stop => stop?.());
            changed();
        },
    };
}
