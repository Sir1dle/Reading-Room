// A shared fight on its way to friends. "pack" runs at the host. "read" runs at a friend, who checks everything before using it.
import { cleanArt, cleanText } from '../net/clean.js';
import { list, text, whole } from '../reply.js';
import { BULLET_NAMES, PATTERN_NAMES } from './arena.js';
import { SHAPE_NAMES as CLASSIC_SHAPES } from './classic/figures.js';
import { cleanLook as cleanClassicLook } from './classic/scan.js';
import { STATUS } from './engine.js';
import { SHAPE_NAMES } from './figures.js';
import { BEYOND, MAX_LEVEL } from './levels.js';
import { cleanEffects, cleanLook } from './scan.js';
import { readTeams } from './team.js';

const MOST = 99999;
const MAX_UNITS = 12;
const MAX_MOVES = 16;
const MAX_PACE = 2.5;
const KINDS = ['minion', 'elite', 'army', 'boss'];
const MOVE_KINDS = ['attack', 'heal', 'buff', 'guard', 'act', 'spare', 'join', 'bluff', 'flee'];
const SLOTS = ['attack', 'skill', 'technique', 'item', 'defend', 'team', 'joined', 'limit', 'bluff', 'flee'];
const TARGETS = ['enemy', 'enemies', 'self', 'ally', 'party'];
const POWERS = ['light', 'normal', 'heavy'];
const TONES = ['good', 'bad'];
const TURNED = { victory: 'defeat', defeat: 'victory' };
const CLASSIC_LOOK = { title: 'In Combat', place: '', layout: 'line', frame: 'ornate', weather: 'none' };

const pick = (value, options, fallback) => (options.includes(value) ? value : fallback);
const color = value => (/^#[0-9a-f]{6}$/i.test(value) ? value : '#a77bff');
export const readId = value => cleanText(value, 40);
const everyone = state => [...state.party, ...state.enemies];
const findUnit = (state, id) => everyone(state).find(unit => unit.id === id);

export const packMove = ({ id, name, note, slot, kind, power, target, effect, status, uses, cooldown, cost, pattern, bullet }) => (
    { id, name, note, slot, kind, power, target, effect, status, uses, cooldown, cost, pattern, bullet });

export function readMove(raw) {
    return {
        id: readId(raw?.id), name: text(raw?.name, 40) || 'Strike', note: text(raw?.note, 80),
        slot: pick(raw?.slot, SLOTS, 'attack'), kind: pick(raw?.kind, MOVE_KINDS, 'attack'), power: pick(raw?.power, POWERS, 'normal'), target: pick(raw?.target, TARGETS, 'enemy'),
        effect: text(raw?.effect, 40), status: pick(raw?.status, Object.keys(STATUS), ''),
        uses: whole(raw?.uses, -1, 99, -1), cooldown: whole(raw?.cooldown, 0, 9, 0), cost: whole(raw?.cost, 0, 100, 0),
        pattern: pick(raw?.pattern, PATTERN_NAMES, 'rain'), bullet: pick(raw?.bullet, BULLET_NAMES, 'orb'),
    };
}

// Moves only go to the player they belong to. How open an enemy is to talking and what the AI noted about it stay with the host.
function packUnit(unit, mode, youId) {
    const { id, name, kind, count, level, hp, maxHp, mercy, spared, statuses, downed, gone, teamRest } = unit;
    const packed = { id, name, kind, count, level, color: unit.color, shape: unit.shape, hp, maxHp, mercy, spared, statuses, downed, gone, teamRest };
    // The turn-based fight shows everyone what the enemies plan.
    if (mode === 'classic' && unit.intent) packed.intent = { move: packMove(unit.intent.move), targetId: unit.intent.targetId };
    if (id !== youId) return packed;
    if (mode === 'classic') return { ...packed, moves: unit.moves.map(packMove) };
    return { ...packed, fight: packMove(unit.fight), acts: unit.acts.map(packMove), items: unit.items.map(packMove) };
}

export function packState(state, mode, youId) {
    const { round, tp, outcome, teams } = state;
    // In a duel everyone sees themselves on the near side.
    const isTurned = Boolean(state.duel && state.enemies.some(unit => unit.id === youId));
    const [near, far] = isTurned ? [state.enemies, state.party] : [state.party, state.enemies];
    return {
        round, tp, outcome: isTurned ? TURNED[outcome] ?? outcome : outcome, teams,
        party: near.map(unit => packUnit(unit, mode, youId)),
        enemies: far.map(unit => packUnit(unit, mode, youId)),
    };
}

function readUnit(raw, side, { mode, players, pictures }) {
    const id = readId(raw?.id);
    const maxHp = whole(raw?.maxHp, 1, MOST, 100);
    const kind = side === 'party' || raw?.kind === 'player' ? 'player' : pick(raw?.kind, KINDS, 'elite');
    const moves = value => list(value).slice(0, MAX_MOVES).map(readMove);
    const unit = {
        id, side, kind, name: text(raw?.name, 80) || 'Unknown',
        count: kind === 'army' ? whole(raw?.count, 1, 9999, 20) : 1, level: raw?.level === BEYOND ? BEYOND : whole(raw?.level, 0, MAX_LEVEL, 0),
        color: color(raw?.color), shape: pick(raw?.shape, mode === 'classic' ? CLASSIC_SHAPES : SHAPE_NAMES, 'human'),
        hp: whole(raw?.hp, 0, maxHp, maxHp), maxHp, mercy: whole(raw?.mercy, 0, 100, 0), spared: raw?.spared === true,
        statuses: list(raw?.statuses).filter(status => Object.hasOwn(STATUS, status?.type)).slice(0, 8).map(({ type, turns }) => ({ type, turns: whole(turns, 1, 9, 1) })),
        downed: whole(raw?.downed, 0, 9, 0), gone: raw?.gone === true, teamRest: whole(raw?.teamRest, 0, 9, 0),
        intent: raw?.intent ? { move: readMove(raw.intent.move), targetId: readId(raw.intent.targetId) } : null,
        ...(kind === 'player' ? { avatar: players.find(player => player.id === id)?.avatar ?? '' } : pictures.get(id)),
    };
    if (raw?.moves) unit.moves = moves(raw.moves);
    if (raw?.fight) Object.assign(unit, { fight: readMove(raw.fight), acts: moves(raw.acts), items: moves(raw.items) });
    return unit;
}

// "players" are those in the room, "pictures" the enemy pictures that arrived so far.
export function readState(raw, { mode, players, pictures, look, effects }) {
    const units = side => list(raw?.[side === 'party' ? 'party' : 'enemies']).slice(0, MAX_UNITS).map(unit => readUnit(unit, side, { mode, players, pictures })).filter(unit => unit.id);
    return {
        round: whole(raw?.round, 1, MOST, 1), tp: whole(raw?.tp, 0, 100, 0), outcome: pick(raw?.outcome, ['victory', 'defeat', 'escaped'], ''),
        teams: readTeams(raw?.teams), party: units('party'), enemies: units('enemy'), look, effects,
    };
}

export const readFightLook = (raw, mode) => (mode === 'classic' ? { ...CLASSIC_LOOK, ...cleanClassicLook(raw) } : { weather: 'none', ...cleanLook(raw) });
// More than one answer of the AI holds: evolved moves bring their own.
export const readEffects = raw => cleanEffects(raw, 40);

export function readPicture(raw) {
    const avatar = cleanArt(raw?.avatar);
    return { id: readId(raw?.id), picture: avatar ? { avatar, art: cleanArt(raw.art) || avatar } : {} };
}

export const readLines = raw => list(raw).slice(0, 12).map(line => cleanText(line, 2000)).filter(Boolean);
export const readCover = raw => (raw ? { heading: text(raw.heading, 80), text: cleanText(raw.text, 4000), ended: raw.ended === true } : null);

// Only a song on SoundCloud. Its cover stays away, because it would be loaded from an address the host picked.
export function readSong(raw) {
    const url = cleanText(raw?.url, 300);
    return /^https:\/\/api\.soundcloud\.com\/tracks\/[\w:%.-]+$/.test(url) ? { url, title: text(raw.title, 120) || 'SoundCloud song', art: '' } : null;
}

export const readSpeeches = (raw, state) => list(raw).slice(0, 4).map(speech => ({
    unit: state.enemies.find(unit => unit.id === readId(speech?.unitId)), text: text(speech?.text, 300), voice: text(speech?.voice, 30) || 'plain',
})).filter(speech => speech.unit && speech.text);

export const readBars = raw => list(raw).slice(0, MAX_UNITS).map(row => ({ id: readId(row?.id), team: readId(row?.team) || readId(row?.id) })).filter(row => row.id);

export function readAccuracy(raw) {
    const accuracy = Number(raw?.accuracy);
    return { id: readId(raw?.id), accuracy: Number.isFinite(accuracy) ? Math.min(1, Math.max(0, accuracy)) : 0 };
}

export const readHits = (raw, state) => ({
    index: whole(raw?.index, 0, MAX_UNITS, 0), isFirst: raw?.isFirst === true,
    results: list(raw?.results).slice(0, MAX_UNITS).map(result => ({ unit: findUnit(state, readId(result?.unitId)), amount: whole(result?.amount, 0, MOST, 0), fell: result?.fell === true })).filter(result => result.unit),
});

export function packEvent({ type, unit, status, amount, fell, actor, members, move, results, text: words, tone }) {
    if (type === 'note') return { type, unitId: unit.id, text: words, tone };
    if (type !== 'action') return { type, unitId: unit.id, status, amount, fell };
    return {
        type, actorId: actor.id, members: members?.map(member => member.id), move: packMove(move),
        results: results.map(({ unit: target, ...result }) => ({ ...result, unitId: target.id })),
    };
}

// Null when it speaks of someone who is not in the fight.
export function readEvent(raw, state) {
    const type = pick(raw?.type, ['action', 'status', 'stunned', 'rose', 'gone', 'note'], '');
    if (type !== 'action') {
        const unit = findUnit(state, readId(raw?.unitId));
        if (!type || !unit || (type === 'status' && !Object.hasOwn(STATUS, raw.status))) return null;
        if (type === 'note') {
            const words = cleanText(raw.text, 200);
            return words ? { type, unit, text: words, tone: pick(raw.tone, TONES, '') } : null;
        }
        return { type, unit, status: raw.status, amount: whole(raw.amount, 0, MOST, 0), fell: raw.fell === true };
    }
    const actor = findUnit(state, readId(raw.actorId));
    if (!actor) return null;
    const members = list(raw.members).slice(0, MAX_UNITS).map(id => findUnit(state, readId(id))).filter(Boolean);
    const results = list(raw.results).slice(0, MAX_UNITS).map(result => ({
        unit: findUnit(state, readId(result?.unitId)), amount: whole(result?.amount, 0, MOST, 0), mercy: whole(result?.mercy, 0, 100, 0),
        crit: result?.crit === true, miss: result?.miss === true, immune: result?.immune === true, heal: result?.heal === true, fell: result?.fell === true, rose: result?.rose === true, spared: result?.spared === true,
        status: pick(result?.status, Object.keys(STATUS), ''),
    })).filter(result => result.unit);
    return { type, actor, move: readMove(raw.move), results, ...(members.length ? { members } : {}) };
}

// What the host knows about everyone's choices, as one player may see it.
export function readPicking(raw) {
    const ids = value => list(value).slice(0, MAX_UNITS).map(readId).filter(Boolean);
    const strike = value => ({ leaderId: readId(value.leaderId), name: text(value.name, 40) || 'Strike' });
    return {
        open: raw?.open === true, lines: list(raw?.lines).slice(0, 4).map(line => cleanText(line, 2000)).filter(Boolean),
        round: whole(raw?.round, 1, MOST, 1), tp: whole(raw?.tp, 0, 100, 0), waiting: ids(raw?.waiting), free: ids(raw?.free),
        mine: raw?.mine ? { ...strike(raw.mine), asking: ids(raw.mine.asking) } : null,
        ask: raw?.ask ? { ...strike(raw.ask), members: ids(raw.ask.members) } : null,
        written: raw?.written ? readMove(raw.written) : null, heard: whole(raw?.heard, 0, Number.MAX_SAFE_INTEGER, 0), note: cleanText(raw?.note, 200),
    };
}

export const packWaves = waves => waves.map(({ enemy, move, targetId, pace }) => ({ enemyId: enemy.id, move: packMove(move), targetId, pace }));

function readPace(raw) {
    const part = value => (Number.isFinite(value) ? Math.min(MAX_PACE, Math.max(1, value)) : 1);
    return { density: part(raw?.density), speed: part(raw?.speed) };
}

// A wave keeps its place in the host's list, because hits are reported by that number.
export function readWaves(raw, state) {
    return list(raw).slice(0, MAX_UNITS).map((wave, index) => ({
        index, enemy: state.enemies.find(unit => unit.id === readId(wave?.enemyId)), move: readMove(wave?.move), targetId: readId(wave?.targetId), pace: readPace(wave?.pace), hits: new Map(),
    })).filter(wave => wave.enemy);
}
