// Fight ideas about what fighters can pull off and what it costs them: broken limbs, a limit break, bluffs and a grade for style.
// Each call makes a fresh mod, because it remembers things for one fight only.
import { tierForce } from '../tiers.js';
import { gapOf, isEnemy, isUp, WITS } from './habits.js';

// Broken limbs. Each part keeps how much of someone's full health was taken from it.
const PARTS = [['torso', 40], ['head', 8], ['left arm', 14], ['right arm', 14], ['left leg', 12], ['right leg', 12]];
const LIMBS = { arm: ['left arm', 'right arm'], leg: ['left leg', 'right leg'] };
const BREAKS_AT = 0.22;
const MENDS_AT = 0.1;
const WEAK_ARM = 0.78;
const SLOW_LEG = 1.15;

export function limbsMod(random = Math.random) {
    const broken = new Map();
    const brokenOf = unit => broken.get(unit) ?? new Set();
    const count = (unit, kind) => LIMBS[kind].filter(part => brokenOf(unit).has(part)).length;
    const hasBody = unit => unit.kind !== 'army' && unit.traits?.body !== 'none';

    function pickPart() {
        let left = random() * PARTS.reduce((sum, [, weight]) => sum + weight, 0);
        return (PARTS.find(([, weight]) => (left -= weight) < 0) ?? PARTS[0])[0];
    }

    function mend(unit, share, say) {
        for (const part of Object.keys(unit.wounds ?? {})) {
            unit.wounds[part] = Math.max(0, unit.wounds[part] - share);
            if (unit.wounds[part] > MENDS_AT || !brokenOf(unit).delete(part)) continue;
            say(unit, `${unit.name}'s ${part} works again.`, 'good');
        }
    }

    return {
        id: 'limbs', order: 55,
        traits: { enemy: { body: { about: 'whether they have arms or legs that can break: "none" for ghosts, slimes, machines without limbs and crowds.', options: ['limbs', 'none'], fallback: 'limbs' } } },
        damage(value, { actor, target, state }) {
            // Players dodge for themselves in Deltarune mode, so there a hurt leg makes attacks faster instead, see "pace".
            const dodges = state.dodging && !isEnemy(target);
            return value * WEAK_ARM ** count(actor, 'arm') * (dodges ? 1 : SLOW_LEG ** count(target, 'leg'));
        },
        pace(value, { targets }) {
            if (!targets.length) return value;
            const slowed = targets.reduce((sum, unit) => sum + SLOW_LEG ** count(unit, 'leg'), 0) / targets.length;
            return { ...value, speed: value.speed * slowed };
        },
        hit({ target, result, say }) {
            if (!hasBody(target) || !isUp(target) || !result.amount) return;
            const share = result.amount / target.maxHp;
            if (result.heal) {
                mend(target, share, say);
                return;
            }
            const part = pickPart();
            target.wounds ??= {};
            target.wounds[part] = Math.min(1, (target.wounds[part] ?? 0) + share);
            const kind = Object.keys(LIMBS).find(name => LIMBS[name].includes(part));
            if (!kind || target.wounds[part] < BREAKS_AT || brokenOf(target).has(part)) return;
            broken.set(target, brokenOf(target).add(part));
            say(target, `${target.name}'s ${part} is broken! ${kind === 'arm' ? 'Their attacks are weaker.' : 'They can hardly dodge.'}`, isEnemy(target) ? 'good' : 'bad');
        },
        closing({ state }) {
            const hurt = [...state.party, ...state.enemies].filter(unit => (unit.hp > 0 || !isEnemy(unit) || unit.kind === 'player') && brokenOf(unit).size);
            return hurt.map(unit => {
                const text = `${unit.name} came out of it with a broken ${[...brokenOf(unit)].join(' and ')}.`;
                return { text, fact: text };
            });
        },
    };
}

// Bluff
const FOOLED = { dull: 0.6, normal: 0.55, sharp: 0.12 };
const BOSS_DOUBT = 0.1;
const HEARD_BEFORE = 0.25;
const ABOVE_YOU = [[30, 0], [10, 0.5]];
const BLUFF = { name: 'Bluff', note: 'Talk big. They may lose a turn, but smart ones punish it.', slot: 'bluff', kind: 'bluff', power: 'normal', target: 'enemy', effect: '', status: '', uses: -1 };

export function bluffMod(random = Math.random) {
    const heard = new Map();

    function chance(actor, enemy) {
        const nerve = tierForce(actor.roll, 'charm') * (ABOVE_YOU.find(([gap]) => gapOf(enemy, actor) >= gap)?.[1] ?? 1);
        return (FOOLED[enemy.traits?.wits] ?? FOOLED.normal) * nerve - (enemy.kind === 'boss' ? BOSS_DOUBT : 0) - HEARD_BEFORE * (heard.get(enemy) ?? 0);
    }

    return {
        id: 'bluff', order: 65,
        traits: { enemy: { wits: WITS } },
        start: ({ state, give }) => state.party.forEach(unit => give(unit, BLUFF)),
        used({ event, say, affect }) {
            const { actor, move, results } = event;
            if (move.kind !== 'bluff') return;
            const enemy = results[0].unit;
            const works = random() < chance(actor, enemy);
            heard.set(enemy, (heard.get(enemy) ?? 0) + 1);
            if (works) {
                affect(enemy, 'stun');
                say(enemy, `${enemy.name} hesitates.`, 'good');
            } else if (enemy.traits?.wits === 'sharp') {
                affect(enemy, 'empower');
                say(enemy, `${enemy.name} sees right through ${actor.name} and makes them pay for it.`, 'bad');
            } else {
                say(enemy, `${enemy.name} does not buy it.`);
            }
        },
    };
}

// Limit break
const DESPERATE = 0.25;
const LIMIT_FORCE = 2.2;
const LIMIT = { note: 'Everything you have left, once.', slot: 'limit', kind: 'attack', power: 'heavy', target: 'enemy', effect: 'together', status: '', uses: 1 };

export function limitMod() {
    const charged = new Set();
    return {
        id: 'limit', order: 70,
        traits: { player: { limit: { about: 'the name of the one desperate ultimate move they would use when nearly dead, at most four words, true to their powers.', max: 40, fallback: 'Last Resort' } } },
        damage: (value, { move }) => (move.slot === 'limit' ? value * LIMIT_FORCE : value),
        round({ state, say, give }) {
            for (const unit of state.party) {
                if (charged.has(unit) || !isUp(unit) || unit.hp / unit.maxHp > DESPERATE) continue;
                charged.add(unit);
                const name = unit.traits?.limit || 'Last Resort';
                give(unit, { ...LIMIT, name });
                say(unit, `${unit.name} is at the limit. ${name} is ready!`, 'good');
            }
        },
    };
}

// Style rank. Every part is a number from 0 to 1, and only the parts that could happen in this fight count.
const RANKS = [['SSS', 0.92, 0.5], ['SS', 0.84, 0.35], ['S', 0.75, 0.25], ['A', 0.64, 0.15], ['B', 0.52, 0.1], ['C', 0.38, 0.05], ['D', 0, 0]];
const IMPRESSION = {
    SSS: 'They fought like legends. Anyone who saw it will talk about it.', SS: 'They fought brilliantly, and anyone who saw it was awed.', S: 'They fought with real flair.',
    A: 'They fought well.', B: 'They fought solidly.', C: 'It was a messy fight.', D: 'It was a clumsy, ugly fight.',
};
const FALL_COST = 0.06;
const FRESH_MOVES = 4;
const HITS_PER_ROUND = 2;

export function styleMod() {
    const moves = [];
    const timing = [];
    let hits = 0;
    let falls = 0;
    let helped = 0;
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

    return {
        id: 'style', order: 90,
        used({ event, accuracy, isTimed }) {
            const { actor, members, move, results } = event;
            if (isEnemy(actor)) return;
            moves.push(`${actor.id} ${move.name}`);
            if (isTimed && ['attack', 'team'].includes(move.slot)) timing.push(accuracy);
            if (members || (['heal', 'buff'].includes(move.kind) && results.some(({ unit }) => unit !== actor))) helped += 1;
        },
        hit({ actor, target, result }) {
            if (isEnemy(actor) && !isEnemy(target) && result.amount && !result.heal) hits += 1;
        },
        fell({ unit }) {
            if (!isEnemy(unit)) falls += 1;
        },
        closing({ state }) {
            const { party, round, dodging, outcome } = state;
            if (!moves.length || !party.length) return [];
            const parts = [
                dodging ? ['dodging', Math.max(0, 1 - hits / (round * party.length * HITS_PER_ROUND))] : ['staying healthy', average(party.map(unit => unit.hp / unit.maxHp))],
                ['variety', Math.min(1, new Set(moves).size / Math.min(moves.length, FRESH_MOVES * party.length))],
                ...(timing.length ? [['timing', average(timing)]] : []),
                ...(party.length > 1 ? [['teamwork', Math.min(1, helped / Math.max(1, round / 2))]] : []),
            ];
            const score = Math.max(0, average(parts.map(([, value]) => value)) - FALL_COST * falls);
            const [rank, , bonus] = RANKS.find(([, least]) => score >= least);
            state.style = { rank, bonus: outcome === 'victory' ? bonus : 0 };
            const [best] = [...parts].sort((a, b) => b[1] - a[1]);
            const [worst] = [...parts].sort((a, b) => a[1] - b[1]);
            return [{ text: `Style rank: ${rank}. Best at ${best[0]}, weakest at ${worst[0]}.`, fact: IMPRESSION[rank] }];
        },
    };
}
