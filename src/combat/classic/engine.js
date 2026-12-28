// The rules. The AI describes the fight, but only this file changes HP.
import { changeMoves, nextMove } from '../moves.js';
import { createChallenge, enemyLevel, isOutclassed, levelDamage, levelHeal, levelTick, levelTogether } from '../levels.js';
import { createRules } from '../rules.js';
import { joinNames, teamBonus } from '../team.js';

const POWER = { light: 65, normal: 110, heavy: 185 };
const TEAM_POWER = 150;
const HEALTH = { minion: 220, elite: 700, army: 1500, boss: 2200 };
const STRENGTH = { minion: 0.5, elite: 0.9, army: 1, boss: 1.25 };
const PLAYER_HEALTH = 1000;
const REVIVE_ROUNDS = 3;
export const MAX_ENEMIES = 8;

export const STATUS = {
    bleed: { label: 'Bleed', icon: 'fa-droplet', damage: 45, turns: 3 },
    burn: { label: 'Burn', icon: 'fa-fire', damage: 65, turns: 2 },
    poison: { label: 'Poison', icon: 'fa-skull-crossbones', damage: 35, turns: 4 },
    stun: { label: 'Stunned', icon: 'fa-star', turns: 2 },
    guard: { label: 'Guarding', icon: 'fa-shield-halved', turns: 1 },
    empower: { label: 'Empowered', icon: 'fa-arrow-up', turns: 2 },
};

const BASIC_MOVES = [
    { name: 'Strike', note: 'A quick hit.', slot: 'attack', kind: 'attack', power: 'normal', target: 'enemy', effect: 'slash', status: '', uses: -1 },
    { name: 'All-Out Attack', note: 'Hits hard, needs rest.', slot: 'attack', kind: 'attack', power: 'heavy', target: 'enemy', effect: 'smash', status: '', uses: -1 },
];
const POTION = { name: 'Healing Potion', note: 'Heals or revives an ally.', slot: 'item', kind: 'heal', power: 'heavy', target: 'ally', effect: 'heal', status: '', uses: 2 };
const YIELD = { name: 'Yield', note: 'Give up and end the duel.', slot: 'flee', kind: 'flee', power: 'normal', target: 'self', effect: '', status: '' };
export const DEFEND = { id: 'defend', name: 'Defend', note: 'Take half damage this round.', slot: 'defend', kind: 'guard', power: 'normal', target: 'self', effect: 'guard', status: 'guard', uses: -1, cooldown: 0 };

const random = list => list[Math.floor(Math.random() * list.length)];
const alive = list => list.filter(unit => unit.hp > 0);
export const isStunned = unit => unit.statuses.some(status => status.type === 'stun');
export const usable = move => move.cooldown === 0 && move.uses !== 0;

export function troopsLeft(unit) {
    return Math.ceil(unit.count * unit.hp / unit.maxHp);
}

// "difficulty" is empty while that idea is off. "mods" are the other ideas that take part, see rules.js.
export function createCombat(scene, players, difficulty = '', mods = []) {
    let nextId = 1;
    const challenge = createChallenge(difficulty, { dodging: false, players: players.length });
    const state = { round: 1, dodging: false, difficulty, look: scene.look, effects: new Map(scene.effects), teams: scene.teams ?? [], party: [], enemies: [], spared: [], beaten: [], outcome: '' };

    const rules = createRules(mods, state, { hurt, give, affect });
    const has = (unit, type) => unit.statuses.some(status => status.type === type);
    const drop = (unit, type) => { unit.statuses = unit.statuses.filter(status => status.type !== type); };

    const prepare = moves => moves.map(move => ({ ...move, id: `move-${nextId++}`, cooldown: 0 }));

    function give(unit, move) {
        unit.moves.push(...prepare([move]));
    }

    function affect(unit, type) {
        if (!type || unit.hp <= 0) return '';
        drop(unit, type);
        unit.statuses.push({ type, turns: STATUS[type].turns });
        return type;
    }

    function addEnemy(data) {
        if (state.enemies.length >= MAX_ENEMIES) return null;
        const maxHp = Math.round(HEALTH[data.kind] * (0.4 + 0.15 * players.length) / 10) * 10;
        const enemy = { ...data, level: enemyLevel(data, players), id: `enemy-${nextId++}`, side: 'enemy', hp: maxHp, maxHp, moves: prepare(data.moves), statuses: [], intent: null };
        state.enemies.push(enemy);
        rules.joined({ enemy });
        return enemy;
    }

    const fighters = players.map(player => {
        const scanned = scene.players.find(item => item.name.toLowerCase() === player.name.toLowerCase());
        const moves = scanned?.moves.length ? [...scanned.moves] : [...BASIC_MOVES];
        if (!moves.some(move => move.slot === 'item')) moves.push(POTION);
        return {
            ...player, ...(scanned?.traits ? { traits: scanned.traits } : {}), side: 'party', kind: 'player', count: 1, color: scanned?.color ?? '#c9b2f0',
            hp: PLAYER_HEALTH, maxHp: PLAYER_HEALTH, moves: prepare(moves), statuses: [], downed: 0, gone: false, teamRest: 0,
        };
    });
    state.party = fighters;
    // Two players against each other: the second one takes the place of the enemies, and nobody plays for them.
    if (scene.duel) {
        const [first, second] = fighters;
        second.side = 'enemy';
        fighters.forEach(unit => give(unit, YIELD));
        Object.assign(state, { party: [first], enemies: [second], duel: { units: [first, second], loser: null, how: '' } });
    }
    scene.enemies.forEach(addEnemy);
    rules.start();

    function concede(unit, how) {
        Object.assign(state.duel, { loser: unit, how });
        state.outcome = unit.side === 'party' ? 'defeat' : 'victory';
    }

    function chooseIntents() {
        if (state.duel) return;
        for (const enemy of alive(state.enemies)) {
            const move = rules.intent(nextMove(enemy, enemy.moves.filter(usable)), { enemy });
            const pool = move.target === 'ally' ? alive(state.enemies) : alive(state.party);
            enemy.intent = { move, targetId: random(pool)?.id };
        }
    }

    function findTargets(actor, move, targetId) {
        const allies = actor.side === 'party' ? state.party : state.enemies;
        const foes = actor.side === 'party' ? state.enemies : state.party;
        if (move.target === 'self') return [actor];
        if (move.target === 'enemies') return alive(foes);
        if (move.target === 'party') return alive(allies);
        if (move.target === 'ally') return [allies.find(unit => unit.id === targetId && !unit.gone && (unit.hp > 0 || move.kind === 'heal')) ?? actor];
        const target = alive(foes).find(unit => unit.id === targetId) ?? random(alive(foes));
        return target ? [target] : [];
    }

    function hurt(unit, amount) {
        unit.hp = Math.max(0, unit.hp - amount);
        if (unit.hp > 0) return false;
        unit.hp = Math.min(unit.maxHp, rules.left(0, { unit, amount }));
        if (unit.hp > 0) return false;
        unit.statuses = [];
        if (state.duel) {
            unit.gone = true;
            state.duel.loser = unit;
        }
        if (unit.side === 'party') unit.downed = REVIVE_ROUNDS;
        else state.beaten.push(unit);
        rules.fell({ unit });
        return true;
    }

    function apply(actor, move, target, spread) {
        const result = { unit: target, amount: 0, crit: false, miss: false, immune: false, heal: false, fell: false, rose: false, status: '' };
        const roll = 0.85 + Math.random() * 0.3;
        if (move.kind === 'heal') {
            result.heal = true;
            result.rose = target.hp === 0;
            const before = target.hp;
            target.hp = Math.min(target.maxHp, target.hp + Math.round(levelHeal(rules.heal(POWER[move.power] * 1.5 * roll, { actor, target, move }), actor)));
            target.downed = 0;
            result.amount = target.hp - before;
        } else if (move.kind === 'attack') {
            result.miss = Math.random() < 0.07;
            result.immune = !result.miss && isOutclassed(actor, target, challenge);
            if (result.miss || result.immune) return result;
            result.crit = Math.random() < 0.1;
            let damage = POWER[move.power] * roll * spread * (STRENGTH[actor.kind] ?? 1);
            if (actor.kind === 'army') damage *= Math.max(0.35, actor.hp / actor.maxHp);
            if (result.crit) damage *= 1.6;
            if (has(actor, 'empower')) damage *= 1.25;
            damage = levelDamage(rules.damage(damage, { actor, target, move }), actor, target, challenge, move);
            if (has(target, 'guard')) damage *= 0.5;
            result.amount = Math.max(1, Math.round(damage));
            result.fell = hurt(target, result.amount);
        }
        result.status = affect(target, move.status);
        rules.hit({ actor, target, move, result });
        return result;
    }

    // One strike by several players. The more of them who land it, the harder it hits.
    function actTogether(leader, { move, targetId, members }) {
        const fighters = alive(state.party).filter(unit => members.includes(unit.id));
        const targets = findTargets(leader, move, targetId);
        fighters.forEach(unit => { unit.teamRest = 2; });
        const results = targets.map(target => {
            const result = { unit: target, amount: 0, crit: false, miss: false, immune: false, heal: false, fell: false, rose: false, status: '' };
            const landed = fighters.filter(() => Math.random() >= 0.07);
            result.miss = !landed.length;
            result.immune = !result.miss && landed.every(unit => isOutclassed(unit, target, challenge));
            if (result.miss || result.immune) return result;
            result.crit = Math.random() < 0.1;
            const boost = teamBonus(landed.length) * (targets.length > 1 ? 0.6 : 1) * (result.crit ? 1.6 : 1);
            let damage = levelTogether(landed.map(unit => ({ unit, damage: rules.damage(TEAM_POWER * (0.85 + Math.random() * 0.3) * (has(unit, 'empower') ? 1.25 : 1) * boost, { actor: unit, target, move }) })), target, challenge);
            if (has(target, 'guard')) damage *= 0.5;
            result.amount = Math.max(1, Math.round(damage));
            result.fell = hurt(target, result.amount);
            rules.hit({ actor: leader, members: fighters, target, move, result });
            return result;
        });
        return { type: 'action', actor: leader, members: fighters, move, results };
    }

    function finished() {
        if (state.outcome === 'escaped') return true;
        if (!alive(state.enemies).length) state.outcome = 'victory';
        else if (!alive(state.party).length) state.outcome = 'defeat';
        return Boolean(state.outcome);
    }

    // Yields one event at a time so the screen can animate each before the next happens.
    function* playRound(choices) {
        const turns = alive(state.duel?.units ?? state.party).filter(unit => choices.has(unit.id)).map(actor => ({ actor, ...choices.get(actor.id) }));
        // In a duel neither side always strikes first.
        if (state.duel && Math.random() < 0.5) turns.reverse();
        turns.sort((a, b) => Number(b.move.kind === 'guard') - Number(a.move.kind === 'guard'));
        turns.push(...alive(state.enemies).filter(unit => unit.intent).map(actor => ({ actor, ...actor.intent })));

        for (const turn of turns) {
            const { actor, move, targetId } = turn;
            if (actor.hp <= 0) continue;
            if (has(actor, 'stun')) {
                drop(actor, 'stun');
                yield { type: 'stunned', unit: actor };
                continue;
            }
            if (move.slot === 'joined') continue;
            if (move.slot === 'team') {
                const event = actTogether(actor, turn);
                rules.used({ event });
                yield event;
                yield* rules.news();
                if (finished()) return;
                continue;
            }
            const targets = findTargets(actor, move, targetId);
            if (!targets.length) continue;
            if (move.power === 'heavy' && move.slot !== 'item') move.cooldown = 2;
            if (move.uses > 0) move.uses -= 1;
            const spread = targets.length > 1 ? 0.6 : 1;
            const event = { type: 'action', actor, move, results: targets.map(target => apply(actor, move, target, spread)) };
            rules.used({ event });
            yield event;
            yield* rules.news();
            if (state.duel && move.kind === 'flee') {
                concede(actor, 'yielded');
                return;
            }
            if (finished()) return;
        }

        for (const unit of [...alive(state.party), ...alive(state.enemies)]) {
            for (const { type } of [...unit.statuses]) {
                if (!STATUS[type].damage || unit.hp <= 0) continue;
                const amount = levelTick(STATUS[type].damage, unit);
                const fell = hurt(unit, amount);
                yield { type: 'status', unit, status: type, amount, fell };
                yield* rules.news();
                if (finished()) return;
            }
        }

        for (const unit of [...state.party, ...state.enemies]) {
            unit.statuses.forEach(status => { status.turns -= 1; });
            unit.statuses = unit.statuses.filter(status => status.turns > 0);
            unit.moves.forEach(move => { move.cooldown = Math.max(0, move.cooldown - 1); });
            if (unit.teamRest) unit.teamRest -= 1;
        }
        rules.round();
        yield* rules.news();
        if (finished()) return;
        for (const unit of state.party.filter(item => item.hp === 0 && !item.gone)) {
            unit.downed -= 1;
            if (unit.downed > 0) continue;
            unit.gone = true;
            yield { type: 'gone', unit };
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

    // For a friend who left the room for good.
    function removePlayer(id) {
        if (state.duel) {
            const unit = state.duel.units.find(item => item.id === id);
            if (unit && !state.outcome) concede(unit, 'left');
            return;
        }
        state.party = state.party.filter(unit => unit.id !== id);
        finished();
    }

    // Plays the others in the sample fights. Real friends always choose for themselves.
    function autoChoice(unit) {
        const hurtAlly = state.party.find(ally => !ally.gone && ally.hp < ally.maxHp * 0.35);
        const heal = unit.moves.find(move => move.kind === 'heal' && usable(move));
        if (hurtAlly && heal) return { move: heal, targetId: hurtAlly.id };
        const attacks = unit.moves.filter(move => !['heal', 'bluff', 'flee'].includes(move.kind) && usable(move));
        return { move: random(attacks) ?? DEFEND, targetId: random(alive(state.enemies))?.id };
    }

    chooseIntents();
    return { state, closing: rules.closing, news: rules.news, playRound, applyUpdate, nextRound, autoChoice, removePlayer };
}

export function describe(event) {
    const { unit } = event;
    if (event.type === 'note') return [event.text];
    if (event.type === 'stunned') return [`${unit.name} is stunned and loses the turn.`];
    if (event.type === 'gone') return [`${unit.name} is out of the fight.`];
    if (event.type === 'status') {
        return [`${unit.name} loses ${event.amount} HP to ${STATUS[event.status].label.toLowerCase()}${event.fell ? ' and falls' : ''}.`];
    }
    const lines = [event.members ? `${joinNames(event.members.map(member => member.name))} used ${event.move.name} together.` : `${event.actor.name} used ${event.move.name}.`];
    for (const result of event.results) {
        const name = result.unit.name;
        if (result.miss) lines.push(`${name} avoided it.`);
        else if (result.immune) lines.push(`${name} is far too strong and was not even scratched.`);
        else if (result.heal) lines.push(`${name} ${result.rose ? 'is back up and ' : ''}recovered ${result.amount} HP.`);
        else if (result.amount) lines.push(`${name} took ${result.amount} damage${result.crit ? ' (critical)' : ''}${result.fell ? ' and fell' : ''}.`);
        if (result.status) lines.push(`${name}: ${STATUS[result.status].label}.`);
    }
    return lines;
}
