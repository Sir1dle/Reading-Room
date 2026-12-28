// Fight ideas that only need rules: enemies that learn, hold back or are too strong for a blade, and blows that hit the wrong side.
// Each call makes a fresh mod, because it remembers things for one fight only.
import { isBeyond } from './levels.js';

const STRONGER = 10;
export const isEnemy = unit => unit.side === 'enemy';
export const isUp = unit => unit.hp > 0 && !unit.spared;
const isWeaponMove = move => ['attack', 'team'].includes(move.slot);
export const gapOf = (unit, to) => (isBeyond(unit) ? Infinity : isBeyond(to) ? -Infinity : unit.level && to.level ? unit.level - to.level : 0);

// Asked once, even when several ideas need it.
export const WITS = { about: 'how fast they learn in a fight and how hard they are to fool: "dull" for beasts, mindless things and crowds, "sharp" only for true tacticians and masters.', options: ['dull', 'normal', 'sharp'], fallback: 'normal' };

// Enemy learns you
const MEMORY = 4;
const LEARNS_AFTER = { dull: Infinity, normal: 3, sharp: 2 };
const LEARNED = [0.7, 0.5, 0.35];

export function learningMod() {
    const seen = new Map();
    const keyOf = move => move.name.toLowerCase();
    const timesOf = (enemy, move) => (seen.get(enemy) ?? []).filter(name => name === keyOf(move)).length;
    const isTooStrong = (actor, enemy) => gapOf(actor, enemy) >= STRONGER;
    const extra = (enemy, move) => timesOf(enemy, move) - (LEARNS_AFTER[enemy.traits?.wits] ?? LEARNS_AFTER.normal);
    return {
        id: 'learning', order: 40,
        traits: { enemy: { wits: WITS } },
        damage(value, { actor, target, move }) {
            if (!isEnemy(target) || isTooStrong(actor, target)) return value;
            const over = extra(target, move);
            return over < 0 ? value : value * LEARNED[Math.min(over, LEARNED.length - 1)];
        },
        used({ event, say }) {
            const { actor, move, results } = event;
            if (isEnemy(actor) || move.kind !== 'attack') return;
            for (const { unit } of results.filter(result => isEnemy(result.unit) && isUp(result.unit))) {
                seen.set(unit, [...(seen.get(unit) ?? []), keyOf(move)].slice(-MEMORY));
                if (extra(unit, move) === 0 && !isTooStrong(actor, unit)) say(unit, `${unit.name} has figured out ${move.name}. Try something else.`, 'bad');
            }
        },
    };
}

// Power limiter
const HELD_BACK = 0.65;
const LET_GO_HEALTH = 0.6;
const LET_GO_ROUND = 4;

export function limiterMod() {
    const holding = new Set();
    return {
        id: 'limiter', order: 30,
        traits: { enemy: { restraint: { about: 'whether they start the fight "holding back". Only for someone clearly stronger than they let on, or who does not take the players seriously yet.', options: ['none', 'holding back'], fallback: 'none' } } },
        joined({ enemy, say }) {
            if (enemy.traits?.restraint !== 'holding back') return;
            holding.add(enemy);
            say(enemy, `${enemy.name} is not fighting seriously yet.`);
        },
        damage: (value, { actor }) => (holding.has(actor) ? value * HELD_BACK : value),
        round({ state, say }) {
            for (const enemy of [...holding]) {
                if (!isUp(enemy)) holding.delete(enemy);
                else if (enemy.hp / enemy.maxHp < LET_GO_HEALTH || state.round >= LET_GO_ROUND) {
                    holding.delete(enemy);
                    say(enemy, `${enemy.name} stops holding back!`, 'bad');
                }
            }
        },
    };
}

// Friendly fire. Without timing bars, only blows that sweep over all enemies can go wrong.
const BAD_TIMING = 0.35;
const WILD_CHANCE = 0.15;
const STRAY = 0.12;

export function friendlyMod(random = Math.random) {
    return {
        id: 'friendly', order: 60,
        used({ event, accuracy, isTimed, state, say, hurt }) {
            const { actor, move } = event;
            if (isEnemy(actor) || move.kind !== 'attack' || (move.power !== 'heavy' && move.slot !== 'team')) return;
            const isBad = isTimed ? isWeaponMove(move) && accuracy < BAD_TIMING : move.target === 'enemies' && random() < WILD_CHANCE;
            const near = state.party.filter(unit => isUp(unit) && unit !== actor && !event.members?.includes(unit));
            if (!isBad || !near.length) return;
            const ally = near[Math.floor(random() * near.length)];
            // It hurts, but a friend never falls to it.
            const amount = Math.min(ally.hp - 1, Math.round(ally.maxHp * STRAY));
            if (amount < 1) return;
            hurt(ally, amount);
            say(ally, `${move.name} went wide and hit ${ally.name} for ${amount}!`, 'bad');
        },
    };
}

// Weapon break
const BLOCKS = { fragile: 2, normal: 3, tough: 5 };
const BROKEN = 0.6;

export function weaponMod() {
    const worn = new Map();
    const limitOf = unit => BLOCKS[unit.traits?.weapon] ?? Infinity;
    const isBroken = unit => (worn.get(unit) ?? 0) >= limitOf(unit);
    // Without levels, only a boss counts as very strong.
    const isMighty = (enemy, unit) => (enemy.level && unit.level ? gapOf(enemy, unit) >= STRONGER : enemy.kind === 'boss');
    return {
        id: 'weapon', order: 50,
        traits: { player: { weapon: { about: 'how much the weapon they fight with can take: "tough" for a famous or masterwork one, "unbreakable" only if the story says so or it is magic made to last, "none" for bare hands and pure magic.', options: ['none', 'fragile', 'normal', 'tough', 'unbreakable'], fallback: 'none' } } },
        damage: (value, { actor, move }) => (isWeaponMove(move) && isBroken(actor) ? value * BROKEN : value),
        hit({ actor, target, move, say }) {
            if (!isEnemy(actor) || isEnemy(target) || move.kind !== 'attack' || move.power !== 'heavy') return;
            if (isBroken(target) || limitOf(target) === Infinity || !target.statuses.some(({ type }) => type === 'guard') || !isMighty(actor, target)) return;
            const blocks = (worn.get(target) ?? 0) + 1;
            worn.set(target, blocks);
            if (isBroken(target)) say(target, `${target.name}'s weapon shatters!`, 'bad');
            else if (blocks === limitOf(target) - 1) say(target, `${target.name}'s weapon is badly cracked. One more block like that will break it.`, 'bad');
            else say(target, `${target.name}'s weapon chips under the blow.`);
        },
    };
}
