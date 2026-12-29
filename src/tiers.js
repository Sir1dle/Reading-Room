// The stat roll: how gifted a character is, from F- to SS+, and very rarely Z. Levels say how far someone has come, tiers what they were born with.
import { getOpenCard } from './host.js';
import { isOn } from './ideas.js';
import { getSettings, saveSettings } from './settings.js';

const LETTERS = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS'];
export const TIERS = [...LETTERS.flatMap(letter => [`${letter}-`, letter, `${letter}+`]), 'Z'];
const TOP = TIERS.length - 1;
const Z_CHANCE = 0.005;
// How often each letter comes up, from F to SS.
const CHANCES = [10, 16, 22, 21, 15, 9, 5, 2];
// How far a single stat can be from the overall tier, in steps.
const SPREAD = 3;
const WEAKEST = 0.75;
const STRONGEST = 1.45;
const Z_FORCE = 2;
// How often everyone may roll for one card. The last roll counts.
const MAX_TRIES = 3;

export const STATS = [
    { id: 'strength', name: 'Strength', about: 'damage dealt' },
    { id: 'toughness', name: 'Toughness', about: 'resistance to hits' },
    { id: 'spirit', name: 'Spirit', about: 'healing done' },
    { id: 'charm', name: 'Charm', about: 'sway over others' },
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const isTier = value => TIERS.includes(value);

function rollTier(random) {
    if (random() < Z_CHANCE) return TOP;
    let left = random() * CHANCES.reduce((sum, chance) => sum + chance, 0);
    const letter = CHANCES.findIndex(chance => (left -= chance) < 0);
    return Math.max(0, letter) * 3 + Math.floor(random() * 3);
}

// Only the host rolls, so nobody can send in a roll of their own.
export function rollStats(random = Math.random) {
    const at = rollTier(random);
    const near = () => (at === TOP ? TOP : clamp(at + Math.floor(random() * (2 * SPREAD + 1)) - SPREAD, 0, TOP - 1));
    return { tier: TIERS[at], stats: Object.fromEntries(STATS.map(({ id }) => [id, TIERS[near()]])) };
}

// Null when this is not a complete roll, such as from a broken save or another version.
export function readRoll(raw) {
    if (!isTier(raw?.tier) || !STATS.every(({ id }) => isTier(raw.stats?.[id]))) return null;
    const tries = clamp(Math.floor(Number(raw.tries)) || 1, 1, MAX_TRIES);
    return { tier: raw.tier, stats: Object.fromEntries(STATS.map(({ id }) => [id, raw.stats[id]])), tries };
}

export const triesLeft = roll => MAX_TRIES - (roll?.tries ?? 0);

const rollsOf = card => getSettings().cardRolls[card || 'none'] ??= {};
// Rolls belong to a character card and a persona name. Null while the idea is off.
export const getRoll = (name, card = getOpenCard()) => (isOn('tiers') ? readRoll(rollsOf(card)[name]) : null);

// Tries are counted for each card, so coming back to a card never gives new ones.
export function rollAgain(name, card = getOpenCard()) {
    const before = getRoll(name, card);
    if (!isOn('tiers') || !triesLeft(before)) return before;
    rollsOf(card)[name] = { ...rollStats(), tries: (before?.tries ?? 0) + 1 };
    saveSettings();
    return getRoll(name, card);
}

// Rolls only for someone who has nothing yet.
export function rollFor(name, card = getOpenCard()) {
    return getRoll(name, card) ?? rollAgain(name, card);
}

// Z is only ever rolled, so nobody can be raised to it.
export const isRaisable = roll => Boolean(roll) && TIERS.indexOf(roll.tier) < TOP - 1;
export function raiseRoll(roll, steps) {
    if (!roll || !steps) return roll;
    const raise = tier => (tier === TIERS[TOP] ? tier : TIERS[Math.min(TOP - 1, TIERS.indexOf(tier) + steps)]);
    return { tier: raise(roll.tier), stats: Object.fromEntries(STATS.map(({ id }) => [id, raise(roll.stats[id])])) };
}

// 1 for someone without a roll, so enemies and players who never rolled stay as they are.
export function tierForce(roll, stat) {
    const at = TIERS.indexOf(roll?.stats[stat]);
    if (at < 0) return 1;
    return at === TOP ? Z_FORCE : WEAKEST + (STRONGEST - WEAKEST) * at / (TOP - 1);
}

// Fighters carry their roll as "roll".
export const tierMod = {
    id: 'tiers', order: 10,
    damage: (value, { actor, target }) => value * tierForce(actor.roll, 'strength') / tierForce(target.roll, 'toughness'),
    heal: (value, { actor }) => value * tierForce(actor.roll, 'spirit'),
    talk: (value, { actor }) => value * tierForce(actor.roll, 'charm'),
};

export const describeRoll = ({ tier, stats }) => `${tier} tier overall (${STATS.map(({ id, name }) => `${name} ${stats[id]}`).join(', ')})`;

// For the story AI. "people" is a list of { name, roll }.
export function tierNote(people) {
    const rolled = people.filter(({ roll }) => roll);
    if (!rolled.length) return '';
    return `[Natural talent, ranked from F- (hopeless) to SS+ (once in a generation), with Z beyond all ranks:
${rolled.map(({ name, roll }) => `${name}: ${describeRoll(roll)}`).join('\n')}
Let it show in how easily things come to them and how others size them up. It is talent, not training. Never name the ranks in the story unless the world itself has them.]`;
}
