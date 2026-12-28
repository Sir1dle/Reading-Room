// Fight ideas that stop the fight for a moment and ask the players something, see moments.js: clashes, final words, mercy and a last stand.
// Each call makes a fresh mod, because it remembers things for one fight only.
import { gapOf, isEnemy, isUp } from './habits.js';
import { mostChosen } from './moments.js';

const standing = state => state.party.filter(isUp);
const idsOf = units => units.map(unit => unit.id);

// Clash
const CLASH_SECONDS = 5;
const PRESSES = 22;
const CLASH_REST = 3;
const CLASH_COST = { boss: 0.05, army: 0.07, elite: 0.1, minion: 0.25 };
const CLASH_HURT = 0.15;
// This many levels between them make it twice as hard, or half as hard.
const CLASH_GAP = 40;

const isBigAttack = move => move?.kind === 'attack' && move.power === 'heavy';

export function clashMod() {
    let last = -Infinity;
    return {
        id: 'clash', order: 72,
        used({ event, state, say, ask, hurt, affect }) {
            const { actor, members, move, results } = event;
            if (isEnemy(actor) || !(isBigAttack(move) || move.slot === 'team') || state.round - last < CLASH_REST) return;
            const enemy = results.find(({ unit, miss, immune }) => !miss && !immune && isUp(unit) && isBigAttack(unit.intent?.move) && !unit.statuses.some(({ type }) => type === 'stun'))?.unit;
            if (!enemy) return;
            last = state.round;
            const theirs = enemy.intent.move.name;
            const who = members ? 'The party' : actor.name;
            ask({
                moment: {
                    kind: 'mash', title: 'Clash!', text: `${move.name} meets ${theirs}. Push it back!`, color: actor.color ?? '', seconds: CLASH_SECONDS,
                    asked: idsOf(standing(state)), waiting: 'Your friends are pushing back...',
                    need: PRESSES * 2 ** Math.min(0.8, Math.max(-1, gapOf(enemy, actor) / CLASH_GAP)),
                },
                settle({ share }) {
                    if (!isUp(enemy)) return;
                    if (share >= 0.5) {
                        affect(enemy, 'stun');
                        say(enemy, `${who} won the clash. ${theirs} was blown away!`, 'good');
                        if (hurt(enemy, Math.max(1, Math.round(enemy.maxHp * CLASH_COST[enemy.kind])))) say(enemy, `${enemy.name} fell.`, 'good');
                        return;
                    }
                    // Losing hurts, but nobody falls to it.
                    for (const unit of (members ?? [actor]).filter(isUp)) hurt(unit, Math.min(unit.hp - 1, Math.round(unit.maxHp * CLASH_HURT)));
                    say(actor, `${enemy.name} won the clash and pushed ${members ? 'everyone' : actor.name} back.`, 'bad');
                },
            });
        },
    };
}

// Final words
const WORDS_SECONDS = 20;
const WORDS = [['respect', 'You fought well.'], ['peace', 'Rest now. It is over.'], ['why', 'Was it worth it?'], ['scorn', 'Nobody will remember you.']];

export function finalWordsMod() {
    const strikers = new Map();
    const spoken = [];
    return {
        id: 'words', order: 75,
        damage(value, { actor, target }) {
            strikers.set(target, actor);
            return value;
        },
        fell({ unit, state, say, ask }) {
            if (!isEnemy(unit) || unit.kind !== 'boss' || !standing(state).length) return;
            const striker = strikers.get(unit);
            const speaker = standing(state).includes(striker) ? striker : standing(state)[0];
            ask({
                moment: {
                    kind: 'choice', title: 'Final words', text: `Time slows. ${unit.name} is on the ground. What does ${speaker.name} say to them?`, color: unit.color ?? '', seconds: WORDS_SECONDS, isSlow: true,
                    canWrite: true, asked: [speaker.id], waiting: `${speaker.name} is choosing their words...`, options: WORDS.map(([id, label]) => ({ id, label })),
                },
                settle({ answers }) {
                    const { option = '', words = '' } = answers.get(speaker.id) ?? {};
                    const line = words || WORDS.find(([id]) => id === option)?.[1];
                    if (!line) {
                        say(speaker, `${speaker.name} says nothing.`);
                        return;
                    }
                    spoken.push({ speaker: speaker.name, to: unit.name, line });
                    say(speaker, `${speaker.name} to ${unit.name}: "${line}"`);
                },
            });
        },
        closing: () => spoken.map(({ speaker, to, line }) => ({
            text: `${speaker} told ${to}: "${line}"`,
            fact: `When ${to} was beaten, ${speaker} said to them: "${line}" ${to} heard it, and it should matter to how they take it.`,
        })),
    };
}

// Mercy moment
const MERCY_SECONDS = 10;

export function mercyMod() {
    const choices = [];
    return {
        id: 'mercy', order: 80,
        traits: { enemy: { mercy: { about: 'whether someone could hold their life in their hands after beating them: "no" for mindless things, crowds, and anyone who would vanish, blow up or never let it come to that.', options: ['yes', 'no'], fallback: 'yes' } } },
        fell({ unit, state, say, ask }) {
            if (!isEnemy(unit) || !['elite', 'boss'].includes(unit.kind) || unit.traits?.mercy === 'no' || !standing(state).length) return;
            ask({
                moment: {
                    kind: 'choice', title: 'Mercy', text: `${unit.name} cannot fight anymore. Their life is in your hands.`, color: unit.color ?? '', seconds: MERCY_SECONDS,
                    asked: idsOf(standing(state)), waiting: 'Your friends are deciding...', options: [{ id: 'spare', label: 'Spare them' }, { id: 'finish', label: 'Finish them' }],
                },
                settle({ answers }) {
                    // Without a clear answer nobody strikes the last blow.
                    const isFinished = mostChosen(answers) === 'finish';
                    choices.push({ name: unit.name, isFinished });
                    if (isFinished) {
                        state.killed = [...state.killed ?? [], unit.name];
                        say(unit, `The party finished ${unit.name}.`, 'bad');
                        return;
                    }
                    unit.spared = true;
                    state.spared.push(unit.name);
                    say(unit, answers.size ? `The party let ${unit.name} live.` : `Nobody struck the last blow. ${unit.name} lives.`, 'good');
                },
            });
        },
        closing: () => choices.map(({ name, isFinished }) => ({
            // The last screen already lists who was spared.
            text: isFinished ? `${name} was finished off.` : '',
            fact: isFinished ? `The party had ${name} at their mercy and chose to kill them. ${name} is dead.` : `The party had ${name} at their mercy and let them live. ${name} will remember that.`,
        })),
    };
}

// Last stand
const STAND_SECONDS = 12;
const WOUND_COST = 0.08;
// After this many there is nothing left to give.
const MOST_WOUNDS = 4;

const health = units => units.reduce((sum, unit) => sum + unit.hp / unit.maxHp, 0) / units.length;

// "lasting" says how many wounds that never heal someone has from earlier last stands.
export function lastStandMod(lasting = () => 0) {
    const asked = new Set();
    return {
        id: 'laststand', order: 85,
        start({ state }) {
            for (const unit of state.party) {
                unit.maxHp = Math.round(unit.maxHp * (1 - WOUND_COST * Math.min(MOST_WOUNDS, lasting(unit.name))));
                unit.hp = Math.min(unit.hp, unit.maxHp);
            }
        },
        fell({ unit, state, ask, say, escape }) {
            // It takes someone to save, and a fight that is going badly.
            const enemies = state.enemies.filter(isUp);
            if (isEnemy(unit) || asked.has(unit) || lasting(unit.name) >= MOST_WOUNDS || !standing(state).length || !enemies.length || health(state.party) >= health(enemies)) return;
            asked.add(unit);
            ask({
                moment: {
                    kind: 'choice', title: 'Last stand', text: 'You can get up one last time and hold them off alone, so the others get away. It will cost you something that never heals.', color: unit.color ?? '', seconds: STAND_SECONDS,
                    asked: [unit.id], waiting: `${unit.name} is making a choice...`, options: [{ id: 'hold', label: 'Hold them off' }, { id: 'stay', label: 'Stay down' }],
                },
                settle({ answers }) {
                    if (answers.get(unit.id)?.option !== 'hold' || !standing(state).length || !state.enemies.some(isUp) || state.outcome) return;
                    state.sacrifice = unit.name;
                    escape();
                    say(unit, `${unit.name} gets up one last time and holds them off. Everyone else gets away!`, 'good');
                },
            });
        },
    };
}
