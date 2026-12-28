// Fight ideas that come from the story: scars, oaths, forbidden power, trust, breaking points and keepsakes, see story/self.js.
// "tracker" is how things stood when the fight began. What the fight changes goes into state.deeds, and from there into the stats.
import { corruptionOf, keepsakeOf, oathForce, scarForce, strainOf, trustForce, trustOf } from '../story/self.js';
import { isEnemy, isUp } from './habits.js';

const isPlayer = unit => unit.kind === 'player';
const tell = (state, deed) => { state.deeds = [...state.deeds ?? [], deed]; };

export function scarsMod(tracker) {
    const forces = new Map();
    const of = unit => {
        if (!forces.has(unit.name)) forces.set(unit.name, scarForce(tracker, unit.name));
        return forces.get(unit.name);
    };
    return {
        id: 'scars', order: 22,
        start({ state }) {
            for (const unit of state.party) {
                unit.maxHp = Math.round(unit.maxHp * of(unit).health);
                unit.hp = Math.min(unit.hp, unit.maxHp);
            }
        },
        damage(value, { actor, target, move }) {
            let now = value;
            if (isPlayer(actor)) now *= of(actor).hits * (move.power === 'heavy' ? of(actor).heavy : 1) * (actor.hp < actor.maxHp / 2 ? of(actor).hurt : 1);
            return isPlayer(target) ? now * of(target).taken : now;
        },
        heal: (value, { actor, target }) => value * (isPlayer(actor) ? of(actor).heals : 1) * (isPlayer(target) ? of(target).healed : 1),
    };
}

export const oathsMod = tracker => ({
    id: 'oaths', order: 24,
    damage: (value, { actor }) => (isPlayer(actor) ? value * (1 + oathForce(tracker, actor.name) / 100) : value),
});

// The more it has a hold on someone, the more power it gives, and every fight feeds it.
const DARK_LEAST = 1.1;
const DARK_MORE = 0.15;
const DARK_FED = 4;
export const corruptionMod = tracker => ({
    id: 'corruption', order: 26,
    start({ state, say }) {
        for (const unit of state.party) {
            const dark = corruptionOf(tracker, unit.name);
            if (!dark) continue;
            tell(state, { kind: 'corrupt', who: unit.name, change: DARK_FED });
            say(unit, `${dark.name} stirs in ${unit.name}.`);
        }
    },
    damage(value, { actor }) {
        const dark = isPlayer(actor) ? corruptionOf(tracker, actor.name) : null;
        return dark ? value * (DARK_LEAST + DARK_MORE * dark.level / 100) : value;
    },
});

const SAVED = 6;
export function trustMod(tracker) {
    const saved = new Set();
    let party = [];
    return {
        id: 'trust', order: 28,
        start({ state }) { ({ party } = state); },
        damage(value, { actor, move }) {
            const others = party.filter(unit => unit !== actor && isUp(unit));
            if (move.slot !== 'team' || !isPlayer(actor) || !others.length) return value;
            return value * trustForce(others.reduce((sum, unit) => sum + trustOf(tracker, actor.name, unit.name), 0) / others.length);
        },
        heal: (value, { actor, target }) => (isPlayer(actor) && isPlayer(target) && actor !== target ? value * trustForce(trustOf(tracker, actor.name, target.name)) : value),
        used({ event, state, say }) {
            const { actor, results } = event;
            if (isEnemy(actor)) return;
            for (const { unit, rose } of results) {
                const pair = [actor.name, unit.name].sort().join('\n');
                if (!rose || unit === actor || saved.has(pair)) continue;
                saved.add(pair);
                tell(state, { kind: 'trust', a: actor.name, b: unit.name, change: SAVED, why: `${actor.name} got ${unit.name} back up in a fight.` });
                say(unit, `${unit.name} will not forget that ${actor.name} got them back up.`, 'good');
            }
        },
    };
}

const FRIEND_FELL = 20;
const SNAPS_AT = 100;
const SNAP_HITS = 1.3;
const SNAP_TAKEN = 1.15;
const LASH_CHANCE = 0.2;
const LASH = 0.1;
export function breakingMod(tracker, random = Math.random) {
    const strain = new Map();
    const snapped = new Set();
    const isPlayerAttack = ({ actor, move }) => !isEnemy(actor) && move.kind === 'attack';
    return {
        id: 'breaking', order: 62,
        start({ state, say }) {
            for (const unit of state.party) {
                const now = strainOf(tracker, unit.name);
                strain.set(unit, now?.strain ?? 0);
                if (!now?.snapped) continue;
                snapped.add(unit);
                say(unit, `${unit.name} is not in control. They hit harder, but not only the enemy.`, 'bad');
            }
        },
        damage: (value, { actor, target }) => value * (snapped.has(actor) ? SNAP_HITS : 1) * (snapped.has(target) ? SNAP_TAKEN : 1),
        fell({ unit, state, say }) {
            if (isEnemy(unit)) return;
            for (const friend of state.party.filter(other => other !== unit && isUp(other) && !snapped.has(other))) {
                strain.set(friend, (strain.get(friend) ?? 0) + FRIEND_FELL);
                tell(state, { kind: 'strain', who: friend.name, change: FRIEND_FELL, why: `Saw ${unit.name} fall.` });
                if (strain.get(friend) < SNAPS_AT) continue;
                snapped.add(friend);
                say(friend, `${friend.name} sees ${unit.name} fall and snaps!`, 'bad');
            }
        },
        used({ event, state, say, hurt }) {
            const { actor, members, move } = event;
            if (members || !isPlayerAttack(event) || !snapped.has(actor) || random() >= LASH_CHANCE) return;
            const near = state.party.filter(unit => unit !== actor && isUp(unit));
            const friend = near[Math.floor(random() * near.length)];
            // It hurts, but a friend never falls to it.
            const amount = friend ? Math.min(friend.hp - 1, Math.round(friend.maxHp * LASH)) : 0;
            if (amount < 1) return;
            hurt(friend, amount);
            say(friend, `${actor.name} lashes out with ${move.name} and hits ${friend.name} for ${amount}!`, 'bad');
        },
        closing: () => [...snapped].map(({ name }) => ({ text: '', fact: `${name} had snapped and fought out of control.` })),
    };
}

const KEPT_HEALTH = 0.15;
export function keepsakesMod(tracker) {
    const broken = new Map();
    return {
        id: 'keepsakes', order: 83,
        left(value, { unit, state, say }) {
            const keepsake = value > 0 || !isPlayer(unit) || broken.has(unit) ? null : keepsakeOf(tracker, unit.name);
            if (!keepsake) return value;
            broken.set(unit, keepsake);
            tell(state, { kind: 'keepsake', who: unit.name, item: keepsake.item });
            say(unit, `${keepsake.item} takes the blow for ${unit.name} and breaks.`, 'good');
            return Math.max(1, Math.round(unit.maxHp * KEPT_HEALTH));
        },
        closing: () => [...broken].map(([{ name }, { item, memory }]) => ({
            text: `${name} was saved by a keepsake: ${item}.`,
            fact: `A keepsake saved ${name} from falling and broke: ${item}. ${memory}`,
        })),
    };
}
