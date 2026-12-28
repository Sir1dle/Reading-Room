// Phobias in a fight: whoever faces their fear hits softer and gets hurt more until it is gone, see story/phobia.js.
// Nothing here is written into the log, because everyone reads that. "onFear" tells only the player it is about.
import { describeFears, fearful, isAfraid } from '../story/phobia.js';
import { same } from '../story/record.js';
import { isUp } from './habits.js';

const WEAKER = 0.8;
const HURT_MORE = 1.15;

export function phobiaMod({ players, tracker, onFear }) {
    const afraid = fearful(players);
    const isFear = (enemy, name) => (enemy?.traits?.dread ?? '').split(',').some(part => same(part, name));
    const isShaken = (unit, state) => unit?.kind === 'player' && afraid.some(({ name }) => same(name, unit.name))
        && (isAfraid(tracker, unit.name) || state.enemies.some(enemy => isUp(enemy) && isFear(enemy, unit.name)));
    let begun = false;
    const scare = enemies => afraid.filter(({ name }) => enemies.some(enemy => isFear(enemy, name))).forEach(({ id }) => onFear(id));
    return {
        id: 'phobias', order: 32,
        ...(afraid.length ? {
            traits: {
                enemy: {
                    dread: { max: 200, fallback: '', about: `the names of the players, separated by commas, whose secret phobia this enemy is or brings with it. Leave it empty when it is nobody's. Never mention a phobia anywhere else in your answer, because the other players read it. The phobias are:\n${describeFears(players)}` },
                },
            },
        } : {}),
        // The first enemies join before the start, so a whole swarm only scares once.
        start({ state }) {
            begun = true;
            scare(state.enemies);
        },
        joined({ enemy }) { if (begun) scare([enemy]); },
        damage(value, { actor, target, state }) {
            return value * (isShaken(actor, state) ? WEAKER : 1) * (isShaken(target, state) ? HURT_MORE : 1);
        },
        talk: (value, { actor, state }) => value * (isShaken(actor, state) ? WEAKER : 1),
    };
}
