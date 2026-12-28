// Choosing a move in a turn-based fight with friends. The host and every friend use this on their own screen.
import { askText, judgeAt, waitText } from '../choose.js';
import { isStunned } from './engine.js';
import { downText } from './screen.js';

// Resolves once everyone's choice is in. "desk" is how the host hears about it. Only the host gets "goOn".
export function pickShared({ screen, desk, goOn = null, signal }) {
    const judge = judgeAt(desk);
    const nameOf = id => screen.nameOf(id) || 'Someone';

    return new Promise(resolve => {
        let busy = false;
        let over = false;
        let shownNote = '';

        function finish() {
            if (over) return;
            over = true;
            stop();
            signal.removeEventListener('abort', finish);
            if (!signal.aborted) screen.play('The round plays out...');
            resolve();
        }

        // Nothing else can be pressed until the host has answered.
        async function during(text, task) {
            if (busy) return;
            busy = true;
            screen.hold(text);
            await task();
            busy = false;
            draw();
        }

        const onTurn = choice => during('Sending your move...', async () => {
            await desk.pick({ moveId: choice.move.id, targetId: choice.targetId, members: choice.members });
            shownNote = '';
        });
        const onWrite = text => during('Judging your attack...', async () => {
            const { move, problem } = await judge(null, text);
            if (over) return;
            shownNote = desk.view().note;
            if (move) {
                screen.clearWriting();
                screen.choose(move);
            } else {
                screen.notice(problem);
            }
        });
        const answer = (leaderId, yes) => during('Sending your answer...', () => desk.answer({ leaderId, yes }));

        function draw() {
            const view = desk.view();
            if (over) return;
            if (!view.open) {
                finish();
                return;
            }
            if (busy) return;
            const player = screen.you();
            const canPick = player && player.hp > 0 && !isStunned(player);
            if (canPick && view.ask) {
                const { leaderId } = view.ask;
                screen.hold(askText(view, nameOf), [
                    { label: 'Join in', icon: 'fa-check', main: true, onClick: () => answer(leaderId, true) },
                    { label: 'Not now', icon: 'fa-xmark', onClick: () => answer(leaderId, false) },
                ]);
            } else if (!canPick || view.mine) {
                const why = canPick || !player ? '' : player.hp > 0 ? 'You are stunned this round. ' : `${downText(player)} `;
                screen.hold(why + waitText(view, nameOf), [
                    ...(canPick ? [{ label: 'Change my move', icon: 'fa-rotate-left', onClick: () => during('Taking it back...', () => desk.unpick()) }] : []),
                    ...(goOn && view.waiting.length ? [{ label: 'Go on without them', icon: 'fa-forward', onClick: goOn }] : []),
                ]);
            } else {
                screen.pick({ free: view.free, onTurn, onWrite });
                if (view.note !== shownNote) screen.notice(view.note);
                shownNote = view.note;
            }
        }

        const stop = desk.watch(draw);
        signal.addEventListener('abort', finish);
        draw();
    });
}
