// The "Adaptive" difficulty: after each fight the next one moves at most one step between Normal, Hard and Extreme.
import { getAdaptive, setAdaptive, STEPS } from '../ideas.js';

// A win counts as easy when nobody is down and the party kept this much of its health.
const EASY = 0.6;
// Enemies this many levels below the party say nothing about how good it is.
const WEAK = 10;

const average = numbers => numbers.reduce((sum, number) => sum + number, 0) / numbers.length;

function stepFor({ outcome, party, beaten }) {
    if (outcome === 'defeat') return -1;
    if (outcome !== 'victory' || !party.length || !beaten.length) return 0;
    const levels = party.map(({ level }) => level).filter(Boolean);
    if (levels.length && average(levels) - Math.max(...beaten.map(({ level }) => level || 0)) >= WEAK) return 0;
    return party.every(({ hp }) => hp > 0) && average(party.map(({ hp, maxHp }) => hp / maxHp)) >= EASY ? 1 : 0;
}

// Returns what the players are told, or nothing when the difficulty stays.
export function adapt(state) {
    const before = STEPS.findIndex(([id]) => id === getAdaptive());
    const after = Math.min(STEPS.length - 1, Math.max(0, before + stepFor(state)));
    if (after === before) return '';
    setAdaptive(STEPS[after][0]);
    return `The next fight will be ${after > before ? 'harder' : 'easier'}: ${STEPS[after][1]}.`;
}
