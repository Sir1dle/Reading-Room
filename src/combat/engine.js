// The rules. The AI describes the fight, but only this file changes HP, TP and mercy.
import { changeMoves, nextMove } from './moves.js';
import { createChallenge, enemyLevel, isOutclassed, levelDamage, levelHeal, levelPace, levelTalk, levelTick, levelTogether } from './levels.js';
import { createRules } from './rules.js';
import { joinNames, teamBonus } from './team.js';

const DAMAGE = { light: 32, normal: 48, heavy: 82 };
const BULLET = { light: 10, normal: 15, heavy: 21 };
const HEAL = { light: 25, normal: 40, heavy: 60 };
const MERCY = { light: 15, normal: 25, heavy: 40 };
const COST = { light: 20, normal: 32, heavy: 50 };
const HEAVY_ATTACK_COST = 25;
const HEALTH = { minion: 110, elite: 380, army: 640, boss: 999 };
const STRENGTH = { minion: 0.6, elite: 0.9, army: 1, boss: 1.15 };
const PATIENCE = { minion: 1.5, elite: 0.8, army: 0.6, boss: 0.5 };
const TEMPER = { easy: 1.6, normal: 1, hard: 0.5, never: 0 };
const PLAYER_HEALTH = 100;
const DEFEND_TP = 16;
const GRAZE_TP = 2;
// In a shared fight every soul grazes for the same TP bar.
const SHARED_GRAZE_TP = 1;
// How hard hits are when each player only dodges for themselves, the same as when playing alone.
const OWN_SOUL = 0.625;
const DOWN_ROUNDS = 4;
const RISE_HEALTH = 20;
export const MAX_ENEMIES = 8;
export const TEMPERS = Object.keys(TEMPER);

export const STATUS = {
    bleed: { label: 'Bleed', icon: 'fa-droplet', damage: 15, turns: 3 },
    burn: { label: 'Burn', icon: 'fa-fire', damage: 21, turns: 2 },
    poison: { label: 'Poison', icon: 'fa-skull-crossbones', damage: 12, turns: 4 },
    stun: { label: 'Stunned', icon: 'fa-star', turns: 2 },
    guard: { label: 'Guarding', icon: 'fa-shield-halved', turns: 1 },
    empower: { label: 'Empowered', icon: 'fa-arrow-up', turns: 2 },
};

const BASIC_MOVES = {
    attack: { name: 'Strike', note: 'A quick hit.', slot: 'attack', kind: 'attack', power: 'normal', target: 'enemy', effect: 'slash', status: '', uses: -1 },
    skill: { name: 'Second Wind', note: 'Heals an ally.', slot: 'skill', kind: 'heal', power: 'normal', target: 'ally', effect: 'heal', status: '', uses: -1 },
    technique: { name: 'Talk', note: 'Try to reach them with words.', slot: 'technique', kind: 'act', power: 'normal', target: 'enemy', effect: '', status: '', uses: -1 },
    item: { name: 'Healing Potion', note: 'Heals or revives an ally.', slot: 'item', kind: 'heal', power: 'heavy', target: 'ally', effect: 'heal', status: '', uses: 2 },
};
export const DEFEND = { id: 'defend', name: 'Defend', note: `Take half damage and gain ${DEFEND_TP}% TP.`, slot: 'defend', kind: 'guard', power: 'normal', target: 'self', effect: 'guard', status: 'guard', uses: -1 };
export const SPARE = { id: 'spare', name: 'Spare', note: 'Ends it peacefully at 100% mercy.', slot: 'technique', kind: 'spare', power: 'light', target: 'enemy', effect: '', status: '', uses: -1 };

const random = list => list[Math.floor(Math.random() * list.length)];
const roll = () => 0.9 + Math.random() * 0.2;
export const isUp = unit => unit.hp > 0 && !unit.spared;
const alive = list => list.filter(isUp);
const has = (unit, type) => unit.statuses.some(status => status.type === type);
const drop = (unit, type) => { unit.statuses = unit.statuses.filter(status => status.type !== type); };
export const isStunned = unit => has(unit, 'stun');

// Everything that is settled on the timing bars.
export const isStrike = move => ['attack', 'team', 'joined'].includes(move.slot);

export function costOf(move) {
    if (move.slot === 'team') return move.cost;
    if (move.slot === 'attack') return move.power === 'heavy' ? HEAVY_ATTACK_COST : 0;
    if (move.slot === 'skill' || (move.slot === 'technique' && !['act', 'spare'].includes(move.kind))) return COST[move.power];
    return 0;
}

export const usable = (move, tp) => move.uses !== 0 && tp >= costOf(move);

// The party shares one TP bar, so what others already picked this turn has to be counted.
export function tpAfter(tp, moves) {
    const gained = Math.min(100, tp + DEFEND_TP * moves.filter(move => move === DEFEND).length);
    return gained - moves.reduce((sum, move) => sum + costOf(move), 0);
}

// Lowers a written move's power until the party can pay for it.
export function fitToTp(move, tp) {
    const levels = ['heavy', 'normal', 'light'];
    const power = levels.slice(levels.indexOf(move.power)).find(level => costOf({ ...move, power: level }) <= tp);
    return power ? { ...move, power } : null;
}

export function troopsLeft(unit) {
    return Math.ceil(unit.count * unit.hp / unit.maxHp);
}

// "difficulty" is empty while that idea is off. "mods" are the other ideas that take part, see rules.js.
export function createCombat(scene, players, difficulty = '', mods = []) {
    let nextId = 1;
    const challenge = createChallenge(difficulty, { dodging: true, players: players.length });
    const scale = 0.1 + 0.225 * players.length;
    // Fewer players means fewer people to share the damage.
    const pressure = 0.5 + 0.125 * Math.min(4, players.length);
    const state = { round: 1, tp: 0, dodging: true, difficulty, look: scene.look, effects: new Map(scene.effects), teams: scene.teams ?? [], party: [], enemies: [], spared: [], beaten: [], outcome: '' };

    const rules = createRules(mods, state, { hurt, give, affect: addStatus });

    const prepare = moves => moves.map(move => ({ ...move, id: `move-${nextId++}` }));

    function give(unit, move) {
        unit.acts.push(...prepare([move]));
    }

    function addEnemy(data) {
        if (alive(state.enemies).length >= MAX_ENEMIES) return null;
        const maxHp = Math.round(HEALTH[data.kind] * scale);
        const enemy = { ...data, level: enemyLevel(data, players), id: `enemy-${nextId++}`, side: 'enemy', hp: maxHp, maxHp, mercy: 0, spared: false, moves: prepare(data.moves), statuses: [], intent: null };
        state.enemies.push(enemy);
        rules.joined({ enemy });
        return enemy;
    }

    state.party = players.map(player => {
        const scanned = scene.players.find(item => item.name.toLowerCase() === player.name.toLowerCase());
        const moves = [...(scanned?.moves ?? [])];
        for (const [slot, move] of Object.entries(BASIC_MOVES)) {
            if (!moves.some(item => item.slot === slot && (slot !== 'attack' || item.power !== 'heavy'))) moves.push(move);
        }
        const ready = prepare(moves);
        const fight = ready.find(move => move.slot === 'attack' && move.power !== 'heavy');
        return {
            ...player, ...(scanned?.traits ? { traits: scanned.traits } : {}), side: 'party', kind: 'player', count: 1, color: scanned?.color ?? '#a77bff',
            hp: PLAYER_HEALTH, maxHp: PLAYER_HEALTH, statuses: [], downed: 0,
            fight, acts: ready.filter(move => move !== fight && move.slot !== 'item'), items: ready.filter(move => move.slot === 'item'),
        };
    });
    scene.enemies.forEach(addEnemy);
    rules.start();

    const gainTp = amount => { state.tp = Math.min(100, state.tp + amount); };

    function chooseIntents() {
        for (const enemy of alive(state.enemies)) {
            const move = rules.intent(nextMove(enemy, enemy.moves.filter(item => item.uses !== 0)), { enemy });
            const pool = move.target === 'ally' ? alive(state.enemies) : alive(state.party);
            enemy.intent = { move, targetId: random(pool)?.id };
        }
    }

    function findTargets(actor, move, targetId) {
        const allies = actor.side === 'party' ? state.party : state.enemies;
        const foes = actor.side === 'party' ? state.enemies : state.party;
        if (move.target === 'self') return [actor];
        if (move.target === 'enemies') return alive(foes);
        if (move.target === 'party') return move.kind === 'heal' && actor.side === 'party' ? allies : alive(allies);
        if (move.target === 'ally') {
            const canHelp = unit => isUp(unit) || (move.kind === 'heal' && unit.side === 'party');
            return [allies.find(unit => unit.id === targetId && canHelp(unit)) ?? actor];
        }
        const target = alive(foes).find(unit => unit.id === targetId) ?? random(alive(foes));
        return target ? [target] : [];
    }

    function finished() {
        if (state.outcome === 'escaped') return true;
        if (!alive(state.enemies).length) state.outcome = 'victory';
        else if (!alive(state.party).length) state.outcome = 'defeat';
        return Boolean(state.outcome);
    }

    function hurt(unit, amount) {
        unit.hp = Math.max(0, unit.hp - amount);
        if (unit.hp > 0) return false;
        unit.hp = Math.min(unit.maxHp, rules.left(0, { unit, amount }));
        if (unit.hp > 0) return false;
        unit.statuses = [];
        if (unit.side === 'party') unit.downed = DOWN_ROUNDS;
        else state.beaten.push(unit);
        rules.fell({ unit });
        return true;
    }

    function addStatus(unit, type) {
        if (!type || !isUp(unit)) return '';
        drop(unit, type);
        // An enemy guards after the party has acted, so it has to last into the next round.
        const extra = unit.side === 'enemy' && type === 'guard' ? 1 : 0;
        unit.statuses.push({ type, turns: STATUS[type].turns + extra });
        return type;
    }

    function calm(enemy, amount) {
        const before = enemy.mercy;
        enemy.mercy = Math.min(100, Math.round(before + amount * PATIENCE[enemy.kind] * TEMPER[enemy.temper] / scale));
        return enemy.mercy - before;
    }

    const blank = unit => ({ unit, amount: 0, crit: false, miss: false, immune: false, heal: false, fell: false, rose: false, spared: false, mercy: 0, status: '' });
    const force = accuracy => (accuracy === 1 ? 1.5 : 0.5 + 0.6 * accuracy);
    const timingTp = accuracy => (accuracy ? Math.round(2 + 6 * accuracy) : 0);

    function apply(actor, move, target, spread, accuracy) {
        const result = blank(target);
        if (move.kind === 'spare') {
            result.spared = target.mercy >= 100;
            if (result.spared) {
                target.spared = true;
                state.spared.push(target.name);
                state.beaten.push(target);
            } else if (!isOutclassed(actor, target, challenge)) {
                result.mercy = calm(target, 5);
            }
            return result;
        }
        if (move.kind === 'act') {
            result.mercy = calm(target, levelTalk(rules.talk(MERCY[move.power] * spread * roll(), { actor, target, move }), actor, target, challenge));
        } else if (move.kind === 'heal') {
            result.heal = true;
            result.rose = target.hp === 0;
            const before = target.hp;
            const amount = actor.side === 'party' ? HEAL[move.power] : HEAL[move.power] * 1.5;
            target.hp = Math.min(target.maxHp, target.hp + Math.round(levelHeal(rules.heal(amount * roll(), { actor, target, move }), actor)));
            target.downed = 0;
            result.amount = target.hp - before;
        } else if (move.kind === 'attack') {
            if (accuracy === 0) {
                result.miss = true;
                return result;
            }
            result.immune = isOutclassed(actor, target, challenge);
            if (result.immune) return result;
            result.crit = move.slot === 'attack' && accuracy === 1;
            const timing = move.slot !== 'attack' ? 1.5 : force(accuracy);
            let damage = DAMAGE[move.power] * roll() * spread * timing;
            if (has(actor, 'empower')) damage *= 1.25;
            damage = levelDamage(rules.damage(damage, { actor, target, move, accuracy }), actor, target, challenge, move);
            if (has(target, 'guard')) damage *= 0.5;
            result.amount = Math.max(1, Math.round(damage));
            result.fell = hurt(target, result.amount);
        }
        result.status = addStatus(target, move.status);
        rules.hit({ actor, target, move, result, accuracy });
        return result;
    }

    function act(actor, move, targetId, accuracy) {
        const targets = findTargets(actor, move, targetId);
        if (!targets.length) return null;
        if (move.uses > 0) move.uses -= 1;
        if (actor.side === 'party') {
            state.tp = Math.max(0, state.tp - costOf(move));
            if (move.slot === 'attack') gainTp(timingTp(accuracy));
            if (move === DEFEND) gainTp(DEFEND_TP);
        }
        const spread = targets.length > 1 ? 0.65 : 1;
        return { type: 'action', actor, move, results: targets.map(target => apply(actor, move, target, spread, accuracy)) };
    }

    // One strike by several players. Each who lands their timing adds damage, and the more who land it the better.
    function actTogether(leader, { move, targetId, members }, choices) {
        const fighters = state.party.filter(unit => members.includes(unit.id) && isUp(unit));
        const targets = findTargets(leader, move, targetId);
        if (!targets.length) return null;
        const timing = new Map(fighters.map(unit => [unit, choices.get(unit.id)?.accuracy ?? 0.8]));
        const landed = fighters.filter(unit => timing.get(unit) > 0);
        state.tp = Math.max(0, state.tp - costOf(move));
        timing.forEach(accuracy => gainTp(timingTp(accuracy)));
        const spread = targets.length > 1 ? 0.65 : 1;
        const results = targets.map(target => {
            const result = blank(target);
            result.miss = !landed.length;
            result.immune = !result.miss && landed.every(unit => isOutclassed(unit, target, challenge));
            if (result.miss || result.immune) return result;
            result.crit = fighters.every(unit => timing.get(unit) === 1);
            const boost = teamBonus(landed.length) * spread;
            let damage = levelTogether(landed.map(unit => ({ unit, damage: rules.damage(DAMAGE.normal * roll() * force(timing.get(unit)) * (has(unit, 'empower') ? 1.25 : 1) * boost, { actor: unit, target, move, accuracy: timing.get(unit) }) })), target, challenge);
            if (has(target, 'guard')) damage *= 0.5;
            result.amount = Math.max(1, Math.round(damage));
            result.fell = hurt(target, result.amount);
            rules.hit({ actor: leader, members: fighters, target, move, result });
            return result;
        });
        return { type: 'action', actor: leader, members: fighters, move, results };
    }

    // These yield one event at a time so the screen can animate each before the next happens.
    // Everything else goes first; attacks follow once they have been timed.
    function* partyActs(choices) {
        for (const actor of alive(state.party).filter(isStunned)) {
            drop(actor, 'stun');
            choices.delete(actor.id);
            yield { type: 'stunned', unit: actor };
        }
        const order = ([, { move }]) => (move.kind === 'guard' ? 0 : 1);
        yield* perform([...choices].filter(([, choice]) => !isStrike(choice.move)).sort((a, b) => order(a) - order(b)), choices);
    }

    const partyAttacks = choices => perform([...choices].filter(([, choice]) => ['attack', 'team'].includes(choice.move.slot)), choices);

    function* perform(turns, choices) {
        for (const [id, choice] of turns) {
            const { move, targetId, accuracy = 0.8 } = choice;
            const actor = state.party.find(unit => unit.id === id);
            const ready = isUp(actor) && !state.outcome;
            const event = !ready ? null : move.slot === 'team' ? actTogether(actor, choice, choices) : act(actor, move, targetId, accuracy);
            if (event) {
                rules.used({ event, accuracy, isTimed: true });
                yield event;
                yield* rules.news();
            }
            if (finished()) return;
        }
    }

    function* enemySupport() {
        for (const enemy of alive(state.enemies)) {
            if (isStunned(enemy)) {
                drop(enemy, 'stun');
                enemy.intent = null;
                yield { type: 'stunned', unit: enemy };
            } else if (enemy.intent && enemy.intent.move.kind !== 'attack') {
                const event = act(enemy, enemy.intent.move, enemy.intent.targetId, 1);
                if (event) {
                    rules.used({ event });
                    yield event;
                    yield* rules.news();
                }
            }
        }
    }

    function incoming() {
        return alive(state.enemies).filter(enemy => enemy.intent?.move.kind === 'attack').map(enemy => {
            const { move, targetId } = enemy.intent;
            if (move.uses > 0) move.uses -= 1;
            const aimed = alive(state.party).filter(unit => move.target === 'enemies' || unit.id === targetId);
            return { enemy, move, targetId: move.target === 'enemies' ? '' : targetId, pace: rules.pace(levelPace(enemy, aimed, challenge), { enemy, targets: aimed, move }), hits: new Map() };
        });
    }

    // The soul stands for the whole party: a hit hurts whoever the attack was aimed at.
    function strike(wave) {
        const standing = alive(state.party);
        const aimed = standing.find(unit => unit.id === wave.targetId) ?? random(standing);
        const targets = wave.targetId ? [aimed] : standing;
        if (wave.targetId) wave.targetId = aimed.id;
        return targets.map(unit => wound(wave, unit, pressure * (targets.length > 1 ? 0.5 : 1)));
    }

    function wound({ enemy, move, hits }, unit, part) {
        let damage = BULLET[move.power] * STRENGTH[enemy.kind] * part * roll();
        if (enemy.kind === 'army') damage *= Math.max(0.4, enemy.hp / enemy.maxHp);
        if (has(enemy, 'empower')) damage *= 1.25;
        damage = levelDamage(rules.damage(damage, { actor: enemy, target: unit, move }), enemy, unit, challenge);
        if (has(unit, 'guard')) damage *= 0.5;
        const amount = Math.max(1, Math.round(damage));
        const fell = hurt(unit, amount);
        hits.set(unit, (hits.get(unit) ?? 0) + amount);
        addStatus(unit, move.status);
        rules.hit({ actor: enemy, target: unit, move, result: { unit, amount, fell } });
        finished();
        return { unit, amount, fell };
    }

    // With friends everyone steers their own soul, so a hit hurts whoever was hit, and most of all the one it was aimed at.
    function strikeOne(wave, id) {
        const unit = alive(state.party).find(item => item.id === id);
        if (!unit) return [];
        return [wound(wave, unit, OWN_SOUL * (challenge?.own ?? 1) * (!wave.targetId ? 0.75 : wave.targetId === id ? 1 : 0.5))];
    }

    // For a friend who left the room for good.
    function removePlayer(id) {
        state.party = state.party.filter(unit => unit.id !== id);
        finished();
    }

    function* endRound() {
        // What happened while dodging is told now, because nothing can be shown in the middle of it.
        yield* rules.news();
        if (finished()) return;
        for (const unit of [...alive(state.party), ...alive(state.enemies)]) {
            for (const { type } of [...unit.statuses]) {
                if (!STATUS[type].damage || !isUp(unit)) continue;
                const amount = levelTick(unit.side === 'party' ? Math.ceil(STATUS[type].damage / 3) : STATUS[type].damage, unit);
                const fell = hurt(unit, amount);
                yield { type: 'status', unit, status: type, amount, fell };
                yield* rules.news();
                if (finished()) return;
            }
        }
        for (const unit of [...state.party, ...state.enemies]) {
            unit.statuses.forEach(status => { status.turns -= 1; });
            unit.statuses = unit.statuses.filter(status => status.turns > 0);
        }
        rules.round();
        yield* rules.news();
        if (finished()) return;
        if (challenge && !challenge.rise) return;
        for (const unit of state.party.filter(item => item.hp === 0)) {
            unit.downed -= 1;
            if (unit.downed > 0) continue;
            unit.hp = RISE_HEALTH;
            yield { type: 'rose', unit };
        }
    }

    function applyUpdate(update) {
        state.look = { ...state.look, ...update.look };
        update.effects.forEach((effect, name) => state.effects.set(name, effect));
        state.enemies = alive(state.enemies);
        for (const change of update.changes) {
            const enemy = state.enemies.find(unit => unit.name.toLowerCase() === change.name.toLowerCase());
            if (!enemy) continue;
            if (change.color) enemy.color = change.color;
            if (change.temper) enemy.temper = change.temper;
            if (change.lines.length) enemy.lines = change.lines;
            if (change.moves.length) enemy.moves = prepare(changeMoves(enemy, change.moves));
            rules.changed({ enemy, change });
        }
        return update.joins.map(addEnemy).filter(Boolean);
    }

    function nextRound() {
        state.round += 1;
        state.enemies = alive(state.enemies);
        chooseIntents();
    }

    chooseIntents();
    return {
        state, closing: rules.closing, news: rules.news, partyActs, partyAttacks, enemySupport, incoming, strike, strikeOne, removePlayer, endRound, applyUpdate, nextRound,
        graze: (shared = false) => gainTp(shared ? SHARED_GRAZE_TP : GRAZE_TP),
    };
}

export function describe(event) {
    const { unit } = event;
    if (event.type === 'note') return [event.text];
    if (event.type === 'stunned') return [`${unit.name} is stunned and loses the turn.`];
    if (event.type === 'rose') return [`${unit.name} gets back up.`];
    if (event.type === 'status') {
        return [`${unit.name} loses ${event.amount} HP to ${STATUS[event.status].label.toLowerCase()}${event.fell ? ' and falls' : ''}.`];
    }
    const { actor, move } = event;
    const lines = [move.kind === 'spare' ? `${actor.name} offered mercy.` : `${actor.name} used ${move.name}!`];
    if (event.members) lines[0] = `${joinNames(event.members.map(member => member.name))} used ${move.name} together!`;
    for (const result of event.results) {
        const { name } = result.unit;
        if (result.spared) lines.push(`${name} was spared.`);
        else if (move.kind === 'act' || move.kind === 'spare') lines.push(result.mercy ? `${name} is ${result.unit.mercy >= 100 ? 'ready to be spared' : 'wavering'}.` : `${name} will not listen.`);
        else if (result.miss) lines.push(`It missed ${name}.`);
        else if (result.immune) lines.push(`${name} is far too strong and was not even scratched.`);
        else if (result.heal) lines.push(`${name} ${result.rose ? 'is back up and ' : ''}recovered ${result.amount} HP.`);
        else if (result.amount) lines.push(`${name} took ${result.amount} damage${result.crit ? ' from a perfect hit' : ''}${result.fell ? ' and fell' : ''}.`);
        if (result.status) lines.push(`${name}: ${STATUS[result.status].label}.`);
    }
    return lines;
}

export function describeWaves(waves, party) {
    const lines = waves.map(({ enemy, move }) => `${enemy.name} attacked with ${move.name}.`);
    for (const unit of party) {
        const amount = waves.reduce((sum, wave) => sum + (wave.hits.get(unit) ?? 0), 0);
        if (amount) lines.push(`${unit.name} took ${amount} damage${unit.hp === 0 ? ' and fell' : ''}.`);
    }
    if (lines.length === waves.length) lines.push('The party dodged everything.');
    return lines;
}
