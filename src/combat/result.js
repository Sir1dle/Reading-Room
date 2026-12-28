// Sums up a finished fight for the story AI.
const names = units => [...new Set(units.map(unit => unit.name))];

function condition({ name, hp, maxHp }) {
    return hp > 0 ? `${name} has ${Math.max(1, Math.round(100 * hp / maxHp))}% health left` : `${name} is down`;
}

const rounds = round => `${round} round${round === 1 ? '' : 's'}`;
const TOLD = { victory: 'won', defeat: 'lost', escaped: 'got away without winning' };

function describeDuel({ round, duel: { units, loser, how } }) {
    const winner = units.find(unit => unit !== loser);
    if (how === 'left') return `${loser.name} left, so ${winner.name} wins the duel.`;
    return how === 'yielded' ? `${loser.name} yielded to ${winner.name} after ${rounds(round)}.` : `${winner.name} beat ${loser.name} in ${rounds(round)}.`;
}

// The last line of a fight for the players.
export function describeEnd({ outcome, round, party, spared = [], duel = null }) {
    if (duel) return describeDuel({ round, duel });
    if (!party.length) return 'Everyone who fought has left.';
    const names = spared.length ? ` Spared: ${[...new Set(spared)].join(', ')}.` : '';
    if (outcome === 'victory') return `Won in ${rounds(round)}.${names}`;
    return outcome === 'escaped' ? `You got away after ${rounds(round)}.${names}` : 'The whole party has fallen.';
}

export function describeResult({ outcome, round, party, beaten, spared = [], closing = [], duel = null }, narration = '') {
    if (duel) {
        return [
            `${duel.units.map(unit => unit.name).join(' and ')} turned on each other and fought a duel. ${describeDuel({ round, duel })}`,
            `Nobody died. Afterwards: ${duel.units.map(condition).join(', ')}.`,
            ...closing.map(({ fact }) => fact),
            narration ? `The last moments: ${narration}` : '',
        ].filter(Boolean).join('\n');
    }
    const defeated = names(beaten).filter(name => !spared.includes(name));
    return [
        `The party ${TOLD[outcome]} after ${rounds(round)}.`,
        defeated.length ? `Defeated: ${defeated.join(', ')}.` : '',
        spared.length ? `Spared: ${[...new Set(spared)].join(', ')}.` : '',
        `Afterwards: ${party.map(condition).join(', ')}.`,
        ...closing.map(({ fact }) => fact),
        narration ? `The last moments: ${narration}` : '',
    ].filter(Boolean).join('\n');
}
