// The menus a player picks a move with in Deltarune mode. Used when playing alone, by the host of a shared fight and by friends.
import { costOf, DEFEND, isStunned, isUp, SPARE, usable } from './engine.js';
import { joinNames, SMALLEST_COST, teamGroups, teamMove } from './team.js';

const WRITE = 'write';
const TOGETHER = 'together';

// In a shared fight the host judges what a player wrote, and the answer comes back through the desk.
export const judgeAt = desk => async (unit, action) => {
    await desk.write(action);
    const { written, note } = desk.view();
    return note || !written ? { problem: note || 'Someone needs your answer first.' } : { move: written };
};

export function askText({ ask }, nameOf) {
    const others = ask.members.filter(id => id !== ask.leaderId).map(nameOf);
    return `${nameOf(ask.leaderId)} wants to use ${ask.name} with ${joinNames(others)}. It takes your turn.`;
}

export function waitText({ mine, waiting }, nameOf) {
    if (mine?.asking.length) return `${mine.name}: asking ${joinNames(mine.asking.map(nameOf))} to join in...`;
    return `${mine ? `You picked ${mine.name}. ` : ''}${waiting.length ? `Waiting for ${joinNames(waiting.map(nameOf))}...` : 'Waiting for the others...'}`;
}

// "judge(unit, action, tp)" resolves with { move } for a written action, or { problem }.
export function createChooser({ screen, getState, judge, signal }) {
    let dropped = false;
    const isOver = () => dropped || signal.aborted;

    async function pickTarget(move) {
        const state = getState();
        if (!['enemy', 'ally'].includes(move.target)) return { move };
        const units = move.target === 'enemy' ? state.enemies.filter(isUp) : state.party.filter(unit => isUp(unit) || move.kind === 'heal');
        const targetId = await screen.menu(units.map(unit => ({ label: unit.name, value: unit.id, unit, note: move === SPARE ? SPARE.note : '' })), { columns: 1 });
        return targetId ? { move, targetId } : null;
    }

    async function pickMove(moves, tp, extra = []) {
        return screen.menu([...moves.map(move => ({
            label: move.name, value: move, note: move.note, disabled: !usable(move, tp),
            side: move.uses >= 0 ? `x${move.uses}` : costOf(move) ? `${costOf(move)}% TP` : '',
        })), ...extra]);
    }

    async function writeMove(unit, tp) {
        const action = await screen.ask(`What does ${unit.name} do?`);
        if (!action || isOver()) return null;
        screen.say([`${unit.name} thinks it over...`], 60000);
        const { move, problem } = await judge(unit, action, tp);
        if (isOver()) return null;
        if (!move) await screen.say([problem]);
        return move ?? null;
    }

    // Asks who joins in, then who gets hit.
    async function pickTeam(unit, tp, partners) {
        const { teams, party } = getState();
        const groups = teamGroups(partners);
        while (!isOver()) {
            const picked = await screen.menu(groups.map(group => {
                const members = [unit, ...group];
                const move = teamMove(teams, members, party.length);
                return {
                    label: group.length > 1 && group.length === partners.length ? 'Everyone' : joinNames(group.map(member => member.name)),
                    value: { move, members: members.map(member => member.id) }, disabled: !usable(move, tp), side: `${costOf(move)}% TP`,
                    note: `${move.name}. ${move.target === 'enemies' ? 'Hits every enemy.' : 'Hits one enemy.'}`,
                };
            }));
            if (!picked) return null;
            const choice = await pickTarget(picked.move);
            if (choice) return { ...choice, members: picked.members };
        }
        return null;
    }

    function actExtras(tp, partners) {
        const write = { label: 'Write your own...', value: WRITE, note: 'Describe anything you want to try.' };
        if (getState().party.length < 2) return [write];
        return [{
            label: 'Strike together...', value: TOGETHER, side: `${SMALLEST_COST}% TP`, disabled: !partners.length || tp < SMALLEST_COST,
            note: partners.length ? 'Attack as one with your friends.' : 'No one is left to join in.',
        }, write];
    }

    // Resolves with a choice, or null when the player steps back to the one before. "written" is a move the player wrote earlier this round.
    async function pickTurn({ unit, tp, partners, canGoBack = false, lines, written = null }) {
        while (!isOver()) {
            screen.say(lines, 0);
            const command = await screen.command(unit, canGoBack);
            if (!command) return null;
            let choice = null;
            if (command === 'defend') choice = { move: DEFEND };
            if (command === 'fight') choice = await pickTarget(unit.fight);
            if (command === 'spare') choice = await pickTarget(SPARE);
            if (command === 'item' || command === 'act') {
                const acts = written ? [...unit.acts, written] : unit.acts;
                let move = await pickMove(command === 'act' ? acts : unit.items, tp, command === 'act' ? actExtras(tp, partners) : []);
                if (move === WRITE) move = await writeMove(unit, tp);
                if (move === TOGETHER) choice = await pickTeam(unit, tp, partners);
                else if (move) choice = await pickTarget(move);
            }
            if (choice) return choice;
        }
        return null;
    }

    async function answerAsk(desk, view, nameOf) {
        const yes = await screen.menu([{ label: 'Join in', value: 'yes' }, { label: 'Not now', value: 'no' }], { prompt: askText(view, nameOf), canGoBack: false });
        if (yes) await desk.answer({ leaderId: view.ask.leaderId, yes: yes === 'yes' });
    }

    async function waitForOthers(desk, view, { nameOf, canPick, goOn }) {
        const late = view.waiting.map(nameOf);
        const prompt = waitText(view, nameOf);
        const options = [
            ...(canPick && view.mine ? [{ label: 'Change my move', value: 'change' }] : []),
            ...(goOn && late.length ? [{ label: 'Go on without them', value: 'go', note: `${joinNames(late)} will defend.` }] : []),
        ];
        if (options.length) {
            const picked = await screen.menu(options, { columns: 1, prompt, canGoBack: false });
            if (picked === 'change') await desk.unpick();
            if (picked === 'go') goOn();
            return;
        }
        screen.say([prompt], 0);
        await new Promise(resolve => {
            const stop = desk.watch(() => { if (dropped) { stop(); resolve(); } });
            signal.addEventListener('abort', () => { stop(); resolve(); }, { once: true });
        });
    }

    // Lets one player pick in a shared fight, until everyone's choice is in. "desk" is how the host hears about it. Only the host gets "goOn".
    async function pickShared({ desk, unitId, goOn = null }) {
        const nameOf = id => getState().party.find(unit => unit.id === id)?.name ?? 'Someone';
        const phaseOf = view => (view.ask ? `ask ${view.ask.leaderId} ${view.ask.members}` : view.mine ? `wait ${JSON.stringify([view.mine, view.waiting])}` : 'pick');
        while (!signal.aborted && desk.view().open) {
            const view = desk.view();
            const unit = getState().party.find(item => item.id === unitId);
            const canPick = Boolean(unit && isUp(unit) && !isStunned(unit));
            const watched = item => (canPick ? phaseOf(item) : String(item.waiting));
            const phase = watched(view);
            dropped = false;
            // Someone's question or the end of picking closes an open menu, but never a half written move.
            const stop = desk.watch(() => {
                const now = desk.view();
                if (now.open && (watched(now) === phase || screen.isWriting())) return;
                dropped = true;
                screen.cancel();
            });
            screen.render(getState(), view.tp);
            if (canPick && view.ask) await answerAsk(desk, view, nameOf);
            else if (!canPick || view.mine) await waitForOthers(desk, view, { nameOf, canPick, goOn });
            else {
                const partners = getState().party.filter(item => view.free.includes(item.id));
                const choice = await pickTurn({ unit, tp: view.tp, partners, lines: view.note ? [view.note] : view.lines, written: view.written });
                if (choice && !isOver()) await desk.pick({ moveId: choice.move.id, targetId: choice.targetId, members: choice.members });
            }
            stop();
        }
        dropped = false;
    }

    return { pickTurn, pickShared };
}
