// Shows what happened on the Deltarune fight screen. The host and friends draw it the same way.
import { isUp, STATUS } from './engine.js';

// The players the coming attacks are meant for.
export function aimedAt({ party }, waves) {
    const everyone = waves.some(wave => !wave.targetId);
    return new Set(party.filter(unit => isUp(unit) && (everyone || waves.some(wave => wave.targetId === unit.id))).map(unit => unit.id));
}

function showResult(screen, result, move) {
    const { unit } = result;
    if (result.spared) screen.float(unit, 'SPARED', 'mercy');
    else if (result.mercy) screen.float(unit, `+${result.mercy}%`, 'mercy');
    else if (result.miss) screen.float(unit, 'MISS', 'miss');
    else if (result.immune) screen.float(unit, 'NO EFFECT', 'miss');
    else if (result.heal) screen.float(unit, result.rose ? 'UP' : `+${result.amount}`, 'heal');
    else if (result.amount) {
        screen.float(unit, String(result.amount), result.crit ? 'crit' : 'hurt');
        screen.recoil(unit, result.crit || move.power === 'heavy');
    } else if (result.status) screen.float(unit, STATUS[result.status].label, 'miss');
}

export async function playEvent(screen, { event, lines, state, signal }) {
    const spoken = screen.say(lines);
    if (event.type === 'action') {
        const { actor, move, results, members = [actor] } = event;
        members.forEach(screen.step);
        await screen.effect(actor, move, results.map(result => result.unit), state.effects);
        if (signal.aborted) return;
        screen.render(state);
        results.forEach(result => showResult(screen, result, move));
    } else {
        screen.render(state);
        if (event.type === 'rose') screen.float(event.unit, 'UP', 'heal');
        if (event.type === 'note' && event.tone === 'bad') screen.recoil(event.unit, false);
        if (event.type === 'status') {
            screen.float(event.unit, String(event.amount), 'hurt');
            screen.recoil(event.unit, false);
        }
    }
    await spoken;
}

// "isFirst" is for the first hit of an attack, which also shows its animation.
export function showHits(screen, { wave, results, state, isFirst }) {
    if (isFirst) screen.effect(wave.enemy, wave.move, results.map(result => result.unit), state.effects);
    for (const { unit, amount, fell } of results) {
        screen.float(unit, fell ? 'DOWN' : String(amount), 'hurt');
        screen.recoil(unit, fell);
    }
    screen.render(state);
}
