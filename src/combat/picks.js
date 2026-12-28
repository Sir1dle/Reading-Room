// The host's side of choosing moves in a shared fight: everyone picks at the same time, and a joint strike needs a yes from every partner.
import { cleanWords } from '../net/clean.js';
import { list, whole } from '../reply.js';
import { JOINED, joinNames, teamMove } from './team.js';
import { packMove, readId } from './wire.js';

const KINDS = ['pick', 'unpick', 'answer', 'write'];
const MAX_WORDS = 200;

// "rules" tells what the kind of fight allows: { defend, able(unit), find(unit, id), cost(move), canUse(move, tp), canJoin(unit), fit(move, tp) }.
// The host's own player uses "desk", which friends have a copy of on their side.
export function openPicks({ table, combat, rules, judge, youId, lines, signal }) {
    const picks = new Map();
    const asks = new Map();
    const written = new Map();
    const heard = new Map();
    const notes = new Map();
    const thinking = new Set();
    const listeners = new Set();
    let open = true;
    let shown = '';
    let count = 0;

    const { state } = combat;
    // In a duel the other player stands on the side of the enemies.
    const fighters = () => state.duel?.units ?? state.party;
    const unitOf = id => fighters().find(unit => unit.id === id);
    const nameOf = id => unitOf(id)?.name ?? '';
    const canPick = id => Boolean(unitOf(id) && rules.able(unitOf(id)));
    function waiting() {
        const missing = fighters().filter(unit => rules.able(unit) && !picks.has(unit.id)).map(unit => unit.id);
        const here = missing.filter(id => table.isHere(id));
        // The host may only be watching, so a round never passes with none of the fighters there.
        return (state.duel || !unitOf(youId)) && !picks.size && !here.length ? missing : here;
    }

    // What defending will bring in is not counted, because that player may still change their mind.
    function tpFor(id) {
        const others = [...picks, ...[...asks].map(([leaderId, ask]) => [leaderId, ask.choice])].filter(([owner]) => owner !== id);
        return (state.tp ?? 0) - others.reduce((sum, [, choice]) => sum + rules.cost(choice.move), 0);
    }

    // Friends who could still be asked: not yet part of a joint strike, and looking at the fight.
    function freeFor(id) {
        if (state.duel) return [];
        const taken = new Set([...asks.values()].flatMap(ask => ask.choice.members));
        return state.party.filter(unit => unit.id !== id && rules.able(unit) && rules.canJoin(unit) && table.isHere(unit.id)
            && !taken.has(unit.id) && !['team', 'joined'].includes(picks.get(unit.id)?.move.slot)).map(unit => unit.id);
    }

    function mineOf(id) {
        const [leaderId, ask] = [...asks].find(([owner, item]) => owner === id || item.yes.has(id)) ?? [];
        if (ask) return { name: ask.choice.move.name, leaderId, asking: ask.choice.members.filter(member => member !== leaderId && !ask.yes.has(member)) };
        const pick = picks.get(id);
        if (!pick) return null;
        return { name: (pick.leaderId ? picks.get(pick.leaderId) : pick).move.name, leaderId: pick.leaderId ?? id, asking: [] };
    }

    function view(id) {
        const [leaderId, ask] = [...asks].find(([owner, item]) => owner !== id && item.choice.members.includes(id) && !item.yes.has(id)) ?? [];
        return {
            open, lines, round: state.round, tp: Math.max(0, tpFor(id)), waiting: waiting(), free: freeFor(id), mine: mineOf(id),
            ask: ask ? { leaderId, name: ask.choice.move.name, members: ask.choice.members } : null,
            written: written.has(id) ? packMove(written.get(id)) : null, heard: heard.get(id) ?? 0, note: notes.get(id) ?? '',
        };
    }

    function push() {
        const now = JSON.stringify(fighters().map(unit => view(unit.id)));
        if (now === shown) return;
        shown = now;
        table.keep('picking', view);
        listeners.forEach(listener => listener());
    }

    function decline(leaderId, id) {
        const ask = asks.get(leaderId);
        asks.delete(leaderId);
        notes.set(leaderId, `${nameOf(id)} did not join in.`);
        ask.yes.forEach(member => notes.set(member, `${nameOf(id)} did not join in.`));
    }

    // Takes back what a player picked. A joint strike falls apart for everyone in it.
    function clear(id) {
        asks.delete(id);
        for (const [leaderId, ask] of [...asks]) if (ask.yes.has(id)) decline(leaderId, id);
        const team = picks.get(picks.get(id)?.leaderId ?? id);
        for (const member of team?.members ?? []) {
            picks.delete(member);
            if (member !== id) notes.set(member, `${nameOf(id)} changed their mind.`);
        }
        picks.delete(id);
    }

    function pickTeam(id, value) {
        const free = freeFor(id);
        const partners = [...new Set(list(value.members).map(readId))].filter(member => member !== id);
        if (!partners.length || !partners.every(member => free.includes(member)) || !rules.canJoin(unitOf(id))) return 'They cannot join in right now.';
        const members = [id, ...partners];
        const move = teamMove(state.teams, members.map(unitOf), state.party.length);
        if (rules.cost(move) > tpFor(id)) return 'There is not enough TP for that.';
        asks.set(id, { choice: { move, members, targetId: readId(value.targetId) }, yes: new Set() });
        return '';
    }

    function pick(id, value) {
        clear(id);
        if (value.moveId === 'team') return pickTeam(id, value);
        const move = value.moveId === 'custom' ? written.get(id) : rules.find(unitOf(id), readId(value.moveId));
        if (!move) return 'That move is not there anymore.';
        if (!rules.canUse(move, tpFor(id))) return rules.cost(move) > tpFor(id) ? 'There is not enough TP for that.' : 'That move cannot be used right now.';
        picks.set(id, { move, targetId: readId(value.targetId) });
        return '';
    }

    function answer(id, value) {
        const leaderId = readId(value.leaderId);
        const ask = asks.get(leaderId);
        if (!ask || leaderId === id || !ask.choice.members.includes(id) || ask.yes.has(id)) return '';
        if (value.yes !== true) {
            decline(leaderId, id);
            return '';
        }
        clear(id);
        ask.yes.add(id);
        if (ask.yes.size < ask.choice.members.length - 1) return '';
        asks.delete(leaderId);
        ask.choice.members.forEach(member => picks.set(member, member === leaderId ? ask.choice : { move: JOINED, leaderId }));
        return '';
    }

    async function write(id, value) {
        const words = cleanWords(value.text, MAX_WORDS);
        if (!words || thinking.has(id)) return '';
        thinking.add(id);
        let result = null;
        try {
            result = await judge(unitOf(id), words);
        } catch (error) {
            console.warn('[Reading Room] Could not judge an action', error);
        }
        thinking.delete(id);
        if (!open || signal.aborted) return '';
        written.delete(id);
        if (!result) return 'The AI could not judge that. Try again or pick a move.';
        const move = rules.fit(result.move, tpFor(id));
        if (!move) return 'There is not enough TP for that.';
        written.set(id, move);
        return '';
    }

    // Every request carries a number that only goes up, so whoever sent it can tell when it was dealt with.
    async function take(id, kind, raw) {
        if (!open || !canPick(id)) return;
        const value = raw && typeof raw === 'object' ? raw : {};
        const number = whole(value.number, 0, Number.MAX_SAFE_INTEGER, 0);
        notes.delete(id);
        const actions = { pick, answer, write, unpick: () => { clear(id); return ''; } };
        const result = actions[kind](id, value);
        const note = kind === 'write' ? await result : result;
        if (note) notes.set(id, note);
        heard.set(id, Math.max(number, heard.get(id) ?? 0));
        table.changed();
    }

    function finish() {
        asks.clear();
        // Whoever did not pick in time, or is not looking, defends.
        for (const unit of fighters()) if (unit.hp > 0 && !picks.has(unit.id)) picks.set(unit.id, { move: rules.defend });
        open = false;
    }

    const stops = KINDS.map(kind => table.on(kind, (id, value) => { take(id, kind, value); }));
    const done = table.until(() => {
        if (open) {
            for (const [leaderId, ask] of [...asks]) {
                const lost = ask.choice.members.find(member => member !== leaderId && !ask.yes.has(member) && !table.isHere(member));
                if (lost) decline(leaderId, lost);
                else if (!table.isHere(leaderId)) clear(leaderId);
            }
            if (!waiting().length) finish();
        }
        push();
        return !open;
    }, signal).then(() => {
        open = false;
        stops.forEach(stop => stop());
        push();
        return picks;
    });

    const request = (kind, value = {}) => take(youId, kind, { ...value, number: ++count });
    return {
        done,
        desk: {
            view: () => view(youId),
            watch(listener) {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
            pick: value => request('pick', value),
            unpick: () => request('unpick'),
            answer: value => request('answer', value),
            write: text => request('write', { text }),
            waitingNames: () => joinNames(waiting().map(nameOf)),
            goOn() {
                if (!open) return;
                finish();
                table.changed();
            },
        },
    };
}
