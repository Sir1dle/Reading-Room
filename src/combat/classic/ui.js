// The flow of a turn-based fight: everyone picks a move, then the round plays out.
// With friends this runs at the host, and "table" and "cast" keep everyone else in step.
import { button } from '../../dom.js';
import { playStory } from '../../music.js';
import { createCast } from '../cast.js';
import { createMoments } from '../moments.js';
import { askMotion } from '../motion.js';
import { createPhases } from '../phase.js';
import { openPicks } from '../picks.js';
import { JOINED } from '../team.js';
import { describeEnd } from '../result.js';
import { startTheme } from '../theme.js';
import { pickShared } from './choose.js';
import { createCombat, DEFEND, describe, isStunned, usable } from './engine.js';
import { createClassicScreen } from './screen.js';

const RULES = {
    defend: DEFEND, able: unit => unit.hp > 0 && !isStunned(unit), cost: () => 0, canUse: usable, canJoin: unit => !unit.teamRest, fit: move => move,
    find: (unit, id) => [...unit.moves, DEFEND].find(move => move.id === id),
};

export function openClassic(source) {
    if (document.getElementById('reading_classic')) return;

    const { table = null, youId } = source;
    const cast = createCast(table, 'classic');
    const closing = new AbortController();
    const { signal } = closing;
    const screen = createClassicScreen(source, {
        onClose() {
            closing.abort();
            table?.close();
            endTheme();
        },
        onLeave: askToLeave,
    });
    const moments = createMoments({ screen, table, youId, source, signal });
    let combat = null;
    let themed = false;
    // What happened between two rounds, for the AI to tell with the next one.
    let between = [];
    const followPhase = createPhases({ screen, cast, isThemed: () => themed, world: source.worldName, signal });

    function endTheme() {
        if (themed) playStory();
        themed = false;
    }

    // The host's screen runs the fight, so closing it ends the fight for everyone.
    function askToLeave() {
        if (!table || screen.isCovered()) screen.close();
        else screen.showCover('End the fight?', 'This ends it for your friends too.', button('rc-act', 'fa-hand-fist', 'Keep fighting', screen.hideCover), button('rc-small', 'fa-xmark', 'End it', screen.close));
    }

    async function judge(unit, action) {
        const result = await source.judge(unit, action, combat.state);
        result.effects.forEach((effect, name) => combat.state.effects.set(name, effect));
        if (result.effects.size) cast.scene();
        return result;
    }

    // The player picks for their own character. Only the sample fights have others in the party here.
    function pickAlone() {
        const { state } = combat;
        return new Promise(resolve => {
            signal.addEventListener('abort', () => resolve(new Map()), { once: true });
            function onTurn(choice) {
                const choices = new Map();
                for (const unit of state.party.filter(item => item.hp > 0)) {
                    choices.set(unit.id, unit.id === youId ? choice : choice?.members?.includes(unit.id) ? { move: JOINED } : combat.autoChoice(unit));
                }
                resolve(choices);
            }
            async function onWrite(action) {
                screen.hold('Judging your attack...');
                let move = null;
                try {
                    ({ move } = await judge(screen.you(), action));
                } catch (error) {
                    console.warn('[Reading Room] Could not judge an action', error);
                }
                if (signal.aborted) return;
                screen.pick({ onTurn, onWrite });
                if (move) {
                    screen.clearWriting();
                    screen.choose(move);
                } else {
                    screen.notice('The AI could not judge that. Try again or pick a move.');
                }
            }
            screen.pick({ onTurn, onWrite });
        });
    }

    // Everyone picks for their own character at the same time.
    async function pickTogether() {
        const { done, desk } = openPicks({ table, combat, rules: RULES, judge, youId, lines: [], signal });
        await pickShared({ screen, desk, goOn: desk.goOn, signal });
        return done;
    }

    function tellAll(lines) {
        screen.write(lines);
        cast.log(lines);
    }

    async function play(events, facts) {
        for (const event of events) {
            if (event.type === 'ask') {
                await moments.run(event);
                if (signal.aborted) return;
                // What the AI wrote may hold a new animation.
                if (event.prepare) cast.scene();
                continue;
            }
            const lines = describe(event);
            facts.push(...lines);
            cast.event(event);
            await screen.show(event, combat.state);
            if (signal.aborted) return;
            screen.write(lines);
        }
    }

    async function playRound() {
        const { state } = combat;
        const gone = table?.takeGone() ?? [];
        gone.forEach(combat.removePlayer);
        if (gone.length) {
            screen.render(state);
            cast.state();
        }

        const facts = between;
        between = [];
        if (!state.outcome) {
            const choices = await (table ? pickTogether() : pickAlone());
            if (signal.aborted) return;
            screen.play('The round plays out...');
            screen.write([`Round ${state.round}`], 'rc-log-round');
            await play(combat.playRound(choices), facts);
            if (signal.aborted) return;
        }
        screen.announce('');
        screen.play('The story continues...');
        cast.say(['The story continues...']);
        let update = null;
        try {
            update = await source.update(state, facts);
        } catch (error) {
            console.warn('[Reading Room] Could not narrate the round', error);
        }
        if (signal.aborted) return;
        if (!update) tellAll(['The AI did not narrate this round, so the fight simply goes on.']);
        if (update?.narration) {
            screen.tell(update.narration);
            cast.story(update.narration);
        }
        if (state.outcome) {
            finish(update?.narration);
            return;
        }

        const joined = update ? combat.applyUpdate(update) : [];
        combat.nextRound();
        screen.render(state);
        cast.scene();
        cast.state();
        if (joined.length) {
            const line = `${joined.map(unit => unit.name).join(' and ')} join${joined.length === 1 ? 's' : ''} the fight`;
            screen.announce(line);
            tellAll([line]);
        }
        followPhase(state);
        await play(combat.news(), between);
    }

    function finish(narration) {
        const { state } = combat;
        const won = state.outcome === 'victory';
        state.closing = combat.closing();
        const growth = new Map((table?.ids() ?? [youId]).map(id => [id, won ? source.reward?.(state.beaten, id, state.style?.bonus) : '']));
        const after = [source.ended?.(state, narration), source.adapt?.(state)].filter(Boolean).join(' ');
        const textFor = id => [describeEnd(state), ...state.closing.map(({ text }) => text), after, growth.get(id)].filter(Boolean).join(' ');
        const heading = state.duel ? 'The duel is over' : { victory: 'Victory', defeat: 'Defeat', escaped: 'You got away' }[state.outcome];
        endTheme();
        const again = source.sample ? [button('rc-act', 'fa-rotate-left', 'Fight again', begin)] : [];
        screen.showCover(heading, textFor(youId), ...again, button('rc-small', 'fa-xmark', 'Leave the fight', screen.close));
        cast.cover(heading, textFor, true);
    }

    async function begin() {
        const heading = 'Reading the scene';
        const text = 'Finding who is here and what they can do...';
        cast.cover(heading, text);
        await askMotion({ showCover: screen.showCover, buttonClass: 'rc-small', setCalm: screen.setCalm });
        if (signal.aborted) return;
        screen.showCover(heading, text, button('rc-small', 'fa-xmark', 'Cancel', screen.close));
        try {
            const scene = await source.setup();
            if (signal.aborted) return;
            themed = await startTheme(scene.enemies, {
                showCover: screen.showCover, buttonClass: 'rc-small', isClosed: () => signal.aborted, world: source.worldName, onTrack: cast.track,
            });
            if (signal.aborted) return;
            screen.reset();
            combat = createCombat(scene, source.players, source.difficulty, source.mods);
            screen.chat.paint([...combat.state.party, ...combat.state.enemies]);
            screen.tell(scene.narration);
            screen.render(combat.state);
            screen.hideCover();
            cast.story(scene.narration);
            between = [];
            cast.begin(combat);
        } catch (error) {
            if (signal.aborted) return;
            console.warn('[Reading Room] Could not start the fight', error);
            screen.showCover('Could not start the fight', error.message || 'Something went wrong.',
                button('rc-act', 'fa-rotate-left', 'Try again', begin), button('rc-small', 'fa-xmark', 'Leave', screen.close));
            cast.cover('Could not start the fight', 'The host can try again.');
            return;
        }
        await play(combat.news(), between);
        while (!signal.aborted && !combat.state.outcome) await playRound();
    }

    screen.open();
    begin();
}
