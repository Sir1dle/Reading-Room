// Signature moves: what a player uses often enough in fights evolves, with a new name and animation. Each player has one.
// The uses are counted here and kept in the stats. The fight side is in combat/signature.js.
import { isOn } from '../ideas.js';
import { text, whole } from '../reply.js';
import { getSettings, saveSettings } from '../settings.js';
import { extra, rows, same } from './record.js';

const PER_PLAYER = 6;
const MAX_MOVES = 30;
const MAX_ANIMATIONS = 40;
const KINDS = ['attack', 'heal', 'act'];
// How often a move has to be used before it evolves, and before it does so once more.
export const EVOLVES_AT = [8, 24];
const FORCE = [1, 1.15, 1.3];

const isMove = (item, name) => same(item.name, name) || same(item.from, name);
export const signatureOf = (moves, who) => moves.find(item => same(item.who, who) && item.stage > 0) ?? null;
export const practisedMove = (moves, who, name) => moves.find(item => same(item.who, who) && isMove(item, name)) ?? null;
export const signatureForce = item => FORCE[item?.stage ?? 0];
export const isDue = item => Boolean(item) && item.uses >= (EVOLVES_AT[item.stage] ?? Infinity);

// Once someone has a signature move, the others are not counted anymore.
export function addPractice(moves, { who, move, uses }) {
    const old = practisedMove(moves, who, move.name);
    if (!old && signatureOf(moves, who)) return moves;
    const next = old ? { ...old, uses: old.uses + uses } : { who, ...move, uses, stage: 0, from: '', basic: move.effect };
    const others = moves.filter(item => item.who === who && item !== old).sort((a, b) => b.uses - a.uses).slice(0, PER_PLAYER - 1);
    return [...moves.filter(item => item.who !== who), ...others, next];
}

export function evolveMove(moves, { who, move, made }) {
    const old = practisedMove(moves, who, move);
    if (!old || old.stage >= EVOLVES_AT.length) return moves;
    return moves.filter(item => item.who !== who).concat({ ...old, ...made, from: old.name, stage: old.stage + 1 });
}

// Animations are too long to be saved again with every reply, so they are kept once in the settings.
const keyOf = (who, name) => `${who}\n${name}`.toLowerCase();
export const animationOf = ({ who, name }) => getSettings().animations[keyOf(who, name)] ?? null;
export function keepAnimation(who, name, animation) {
    const { animations } = getSettings();
    animations[keyOf(who, name)] = animation;
    Object.keys(animations).slice(0, -MAX_ANIMATIONS).forEach(key => { delete animations[key]; });
    saveSettings();
}

export const signatureExtra = extra({ id: 'signature', key: 'signature', start: [], read: (raw, before) => before, record: () => undefined });

export const signatureNote = ({ tracker }) => {
    const lines = (tracker?.signature ?? []).filter(({ stage }) => stage > 0).map(({ who, name, note, from }) => `${who}: ${name}, which grew out of ${from}. ${note}`);
    return lines.length ? `[Signature moves, earned by using them again and again:
${lines.join('\n')}
People who have seen one remember it, and some know the player by it. Only the player decides when to use it.]` : '';
};

export function signatureNews(now, before) {
    return (now ?? []).filter(({ who, name, stage }) => stage > 0 && !(before ?? []).some(item => item.who === who && item.stage === stage && same(item.name, name)))
        .map(({ who, name, from, note }) => ({ name: `${who}: ${from} became ${name}`, about: note }));
}

export const shownSignature = moves => moves.map(({ who, name, note, from, uses, stage }) => ({ who, name, note, from, uses, stage }));
export const cleanSignature = raw => rows(raw, MAX_MOVES, item => ({
    who: text(item.who, 80), name: text(item.name, 40), note: text(item.note, 80), from: text(item.from, 40), uses: whole(item.uses, 0, 99999, 0), stage: whole(item.stage, 0, EVOLVES_AT.length, 0),
}));

// What of a move is worth keeping, or null for one that cannot become a signature.
export function practice({ id, name, note, slot, kind, power, target, effect, status }) {
    if (id === 'custom' || !KINDS.includes(kind) || !['attack', 'skill', 'technique'].includes(slot)) return null;
    return { name, note, slot, kind, power, target, effect, status };
}

export const signaturesIn = tracker => (isOn('signature') ? tracker?.signature ?? [] : []);
