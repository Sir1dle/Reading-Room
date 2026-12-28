// Late arrival: a friend who joins a running story gets an entrance, written by the AI with its next reply. They may say how they arrive.
import { isOn } from '../ideas.js';
import { cleanWords } from '../net/clean.js';

export const MAX_ENTRANCE = 500;

// "wasHere" says whether someone with this name already played in this chat. "isRunning" is whether players already wrote in it when it was opened.
export function createArrivals({ players, wasHere, isRunning = false }) {
    const keyOf = name => name.trim().toLowerCase();
    // Everyone who was looked at once, so nobody arrives twice.
    const met = new Set(isRunning ? [] : players.map(({ name }) => keyOf(name)));
    // Those who left before their entrance.
    const owed = new Set();
    let waiting = [];
    let told = [];
    const here = item => players.some(({ id }) => id === item.id);
    const shown = items => items.filter(here).map(({ id, wish }) => ({ name: players.find(player => player.id === id).name, wish }));

    // Someone joined or left.
    function refresh() {
        for (const { id, name, host } of players) {
            const key = keyOf(name);
            if (met.has(key)) continue;
            met.add(key);
            const isOwed = owed.delete(key);
            if (isOn('arrival') && !host && (isOwed || !wasHere(name))) waiting.push({ id, key, wish: '', answered: false });
        }
        for (const { key } of waiting.filter(item => !here(item))) {
            met.delete(key);
            owed.add(key);
        }
        waiting = waiting.filter(here);
    }
    refresh();

    return {
        refresh,
        // Whether this player still has to say how they arrive.
        asks: id => isOn('arrival') && waiting.some(item => item.id === id && !item.answered),
        // Returns whether it was still asked.
        answer(id, wish) {
            const item = waiting.find(entry => entry.id === id && !entry.answered);
            if (item) Object.assign(item, { wish: cleanWords(wish, MAX_ENTRANCE).trim(), answered: true });
            return Boolean(item);
        },
        list: () => (isOn('arrival') ? shown(waiting) : []),
        told: () => (isOn('arrival') ? shown(told) : []),
        // The AI wrote the entrances.
        done() {
            told = waiting;
            waiting = [];
        },
        // That reply was deleted, so they still have to come in.
        undo() {
            waiting = [...told.filter(here), ...waiting];
            told = [];
        },
    };
}

export const arrivalNote = ({ arrivals = [] }) => (arrivals.length ? `[New in the story: ${arrivals.map(({ name }) => name).join(' and ')}. They were not in any scene until now.
${arrivals.map(({ name, wish }) => (wish ? `This is how ${name} wants to arrive: ${wish}` : `${name} leaves it to you how they arrive, so make it fit who they are.`)).join('\n')}
Give each of them a proper entrance in this reply: how they come into the scene, what the others notice first, and how the people here react. For this one moment you may describe their arrival yourself, but do not decide what they think, and let them speak for themselves. Give them a reason to be here and something to do, and then hand over to the players.]` : '');
