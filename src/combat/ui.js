// The flow of a fight: everyone picks, the party acts, the enemies speak, then the soul dodges.
// With friends this runs at the host, and "table" and "cast" keep everyone else in step.
import { button } from '../dom.js';
import { playStory } from '../music.js';
import { dodge, timeAttacks } from './arena.js';
import { createCast } from './cast.js';
import { createChooser, judgeAt } from './choose.js';
import { costOf, createCombat, DEFEND, describe, describeWaves, fitToTp, isStrike, isStunned, isUp, SPARE, tpAfter, usable } from './engine.js';
import { createMoments } from './moments.js';
import { askMotion } from './motion.js';
import { createPhases } from './phase.js';
import { openPicks } from './picks.js';
import { aimedAt, playEvent, showHits } from './replay.js';
import { describeEnd } from './result.js';
import { createScreen } from './screen.js';
import { JOINED } from './team.js';
import { startTheme } from './theme.js';
import { nameVoice } from './voices.js';

const DODGE_SECONDS = 7;
const MAX_SPEAKERS = 3;
// How long friends get to finish their own bars and dodging after the host is done.
const BAR_PATIENCE = 7;
const DODGE_PATIENCE_MS = 6000;
// A little under the second a soul is safe after a hit, because messages do not travel evenly.
const HIT_GAP_MS = 800;

const RULES = {
    defend: DEFEND, able: unit => isUp(unit) && !isStunned(unit), cost: costOf, canUse: usable, canJoin: () => true, fit: fitToTp,
    find: (unit, id) => [unit.fight, ...unit.acts, ...unit.items, DEFEND, SPARE].find(move => move.id === id),
};

const random = list => list[Math.floor(Math.random() * list.length)];

export function openCombat(source) {
    if (document.getElementById('reading_combat')) return;

    const { table = null, youId } = source;
    const cast = createCast(table, 'deltarune');
    const closing = new AbortController();
    const { signal } = closing;
    const screen = createScreen(source, () => {
        closing.abort();
        table?.close();
        endTheme();
    }, { onLeave: askToLeave });
    const moments = createMoments({ screen, table, youId, source, signal });
    let combat = null;
    let flavour = [];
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
        else screen.showCover('End the fight?', 'This ends it for your friends too.', button('rc-back', 'fa-khanda', 'Keep fighting', screen.hideCover), button('rc-back', 'fa-xmark', 'End it', screen.close));
    }

    function showCover(heading, text, ...actions) {
        screen.showCover(heading, text, ...actions);
        cast.cover(heading, text);
    }

    const leave = () => button('rc-back', 'fa-xmark', 'Leave', screen.close);
    const plannedTp = choices => tpAfter(combat.state.tp, [...choices.values()].map(choice => choice.move));

    async function judge(unit, action) {
        const result = await source.judge(unit, action, combat.state);
        result.effects.forEach((effect, name) => combat.state.effects.set(name, effect));
        if (result.effects.size) cast.scene();
        return result;
    }

    async function judgeAlone(unit, action, tp) {
        let result = null;
        try {
            result = await judge(unit, action);
        } catch (error) {
            console.warn('[Reading Room] Could not judge an action', error);
        }
        const move = result && fitToTp(result.move, tp);
        return move ? { move } : { problem: result ? 'There is not enough TP for that.' : 'The AI could not judge that. Try again or pick a move.' };
    }

    const { pickTurn } = createChooser({ screen, getState: () => combat.state, judge: judgeAlone, signal });

    async function pickAll() {
        const { state } = combat;
        const earlier = [];
        const ready = state.party.filter(unit => isUp(unit) && !isStunned(unit));
        let choices = new Map();
        while (choices.size < ready.length && !signal.aborted) {
            const [unit, ...partners] = ready.filter(item => !choices.has(item.id));
            const tp = plannedTp(choices);
            screen.render(state, tp);
            const choice = await pickTurn({ unit, tp, partners, canGoBack: earlier.length > 0, lines: flavour });
            if (choice) {
                earlier.push(new Map(choices));
                choices.set(unit.id, choice);
                partners.filter(partner => choice.members?.includes(partner.id)).forEach(partner => choices.set(partner.id, { move: JOINED, leaderId: unit.id }));
            } else if (earlier.length) {
                choices = earlier.pop();
            }
        }
        screen.render(state);
        return choices;
    }

    // Everyone picks for their own character at the same time.
    async function pickTogether() {
        const { done, desk } = openPicks({ table, combat, rules: RULES, judge, youId, lines: flavour.filter(Boolean), signal });
        const { pickShared } = createChooser({ screen, getState: () => combat.state, judge: judgeAt(desk), signal });
        await pickShared({ desk, unitId: youId, goOn: desk.goOn });
        const choices = await done;
        if (!signal.aborted) screen.render(combat.state);
        return choices;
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
            await playEvent(screen, { event, lines, state: combat.state, signal });
            if (signal.aborted) return;
        }
    }

    async function attack(choices, facts) {
        const attackers = combat.state.party.filter(unit => isUp(unit) && choices.has(unit.id) && isStrike(choices.get(unit.id).move))
            .map(unit => ({ id: unit.id, team: choices.get(unit.id).leaderId ?? unit.id, color: unit.color, image: screen.face(unit) }));
        if (!attackers.length) return;
        const results = new Map();
        const settle = (id, accuracy) => {
            results.set(id, accuracy);
            table.send('stopped', { id, accuracy });
        };
        cast.bars(attackers);
        attackers.filter(({ id }) => table && !table.isHere(id)).forEach(({ id }) => settle(id, 0));
        const stop = table?.on('stop', (id, value) => {
            const accuracy = Number(value?.accuracy);
            if (!Number.isFinite(accuracy) || results.has(id) || !attackers.some(item => item.id === id)) return;
            settle(id, Math.min(1, Math.max(0, accuracy)));
        });
        const accuracy = await timeAttacks(screen.openBars(), {
            attackers, surface: screen.root, signal,
            ...(table ? { isMine: id => id === youId, results, onStop: settle, patience: BAR_PATIENCE, keepGoing: true } : {}),
        });
        stop?.();
        if (signal.aborted) return;
        accuracy.forEach((value, id) => { choices.get(id).accuracy = value; });
        await play(combat.partyAttacks(choices), facts);
    }

    async function dodgeAlone(waves, from) {
        const { state } = combat;
        await dodge(screen.arena, {
            waves, seconds: DODGE_SECONDS, from, spin: !screen.isCalm(), surface: screen.root, signal,
            over: () => Boolean(state.outcome),
            onHit(wave) {
                const isFirst = !wave.hits.size;
                showHits(screen, { wave, results: combat.strike(wave), state, isFirst });
            },
            onGraze() {
                combat.graze();
                screen.render(state);
            },
        });
    }

    // Everyone steers their own heart on their own screen and reports what hit them. Only the host changes HP.
    async function dodgeTogether(waves) {
        const { state } = combat;
        const you = state.party.find(unit => unit.id === youId);
        const standing = state.party.filter(isUp);
        const dodging = new Set(standing.filter(unit => table.isHere(unit.id)).map(unit => unit.id));
        const lastHits = new Map();

        function hit(id, index) {
            const wave = waves[index];
            if (!wave || state.outcome) return;
            const isFirst = !wave.hits.size;
            const results = combat.strikeOne(wave, id);
            if (!results.length) return;
            cast.hits(index, results, isFirst);
            showHits(screen, { wave, results, state, isFirst });
            table.changed();
        }
        function report(id, index) {
            const now = performance.now();
            if (!dodging.has(id) || now - (lastHits.get(id) ?? -Infinity) < HIT_GAP_MS) return;
            lastHits.set(id, now);
            hit(id, index);
        }
        function graze(id) {
            if (!dodging.has(id)) return;
            combat.graze(true);
            screen.render(state);
            cast.state();
        }

        const stops = [
            table.on('hit', (id, value) => report(id, value?.index)),
            table.on('graze', graze),
            table.on('dodged', id => dodging.delete(id)),
        ];
        cast.dodge(waves, DODGE_SECONDS);
        // Whoever is not looking cannot dodge, so what was aimed at them lands once.
        for (const { id } of standing.filter(unit => !dodging.has(unit.id))) {
            waves.forEach((wave, index) => { if (!wave.targetId || wave.targetId === id) hit(id, index); });
        }
        if (dodging.has(youId)) {
            await dodge(screen.arena, {
                waves, seconds: DODGE_SECONDS, from: screen.locate(you), spin: !screen.isCalm(), surface: screen.root, signal,
                over: () => Boolean(state.outcome) || !isUp(you),
                onHit: wave => report(youId, waves.indexOf(wave)),
                onGraze: () => graze(youId),
                keepGoing: true,
            });
            dodging.delete(youId);
        }
        const late = new AbortController();
        const giveUp = () => late.abort();
        const timer = setTimeout(giveUp, DODGE_PATIENCE_MS + (you && isUp(you) ? 0 : DODGE_SECONDS * 1000));
        signal.addEventListener('abort', giveUp);
        await table.until(() => Boolean(state.outcome) || !state.party.some(unit => dodging.has(unit.id) && isUp(unit) && table.isHere(unit.id)), late.signal);
        clearTimeout(timer);
        signal.removeEventListener('abort', giveUp);
        stops.forEach(stop => stop());
    }

    async function defend(facts) {
        const { state } = combat;
        const waves = combat.incoming();
        const speeches = state.enemies.filter(unit => isUp(unit) && unit.lines.length).slice(0, MAX_SPEAKERS).map(unit => ({ unit, text: random(unit.lines), voice: nameVoice(unit) }));
        const lines = waves.map(({ enemy, move }) => `${enemy.name} uses ${move.name}!`);
        if (waves.length || speeches.length) cast.speak(speeches, lines);
        const speech = screen.speak(speeches);
        if (waves.length || speeches.length) await screen.say(lines, 1300, speech.done);
        speech.end();
        if (!waves.length || signal.aborted) return;

        const aimed = aimedAt(state, waves);
        const first = state.party.find(unit => aimed.has(unit.id)) ?? state.party.find(isUp);
        screen.threaten(aimed);
        screen.say([state.round === 1 ? 'Move the heart with the arrow keys, or drag anywhere.' : ''], 0);
        await (table ? dodgeTogether(waves) : dodgeAlone(waves, screen.locate(first)));
        screen.threaten(null);
        if (signal.aborted) return;
        facts.push(...describeWaves(waves, state.party));
        screen.render(state);
        cast.state();
    }

    async function playRound() {
        const { state } = combat;
        const facts = between;
        between = [];
        const gone = table?.takeGone() ?? [];
        gone.forEach(combat.removePlayer);
        if (gone.length) {
            screen.render(state);
            cast.state();
        }
        const choices = state.outcome ? new Map() : await (table ? pickTogether() : pickAll());
        const steps = [
            () => play(combat.partyActs(choices), facts),
            () => attack(choices, facts),
            () => play(combat.enemySupport(), facts),
            () => defend(facts),
            () => play(combat.endRound(), facts),
        ];
        for (const step of steps) {
            if (signal.aborted) return;
            if (!state.outcome) await step();
        }
        if (signal.aborted) return;

        screen.say(['...'], 0);
        cast.say(['...']);
        let update = null;
        try {
            update = await source.update(state, facts);
        } catch (error) {
            console.warn('[Reading Room] Could not narrate the round', error);
        }
        if (signal.aborted) return;
        if (state.outcome) {
            finish(update?.narration);
            return;
        }
        const joined = update ? combat.applyUpdate(update) : [];
        combat.nextRound();
        const threat = state.enemies.find(unit => isUp(unit) && unit.intent);
        flavour = [
            update ? update.narration : 'The AI did not narrate this round, so the fight simply goes on.',
            joined.length ? `${joined.map(unit => unit.name).join(' and ')} join${joined.length === 1 ? 's' : ''} the fight!` : '',
            !update?.narration && threat ? `${threat.name} readies ${threat.intent.move.name}.` : '',
        ];
        screen.render(state);
        cast.scene();
        cast.state();
        followPhase(state);
        await play(combat.news(), between);
    }

    function finish(narration) {
        const { state } = combat;
        const won = state.outcome === 'victory';
        state.closing = combat.closing();
        const growth = new Map((table?.ids() ?? [youId]).map(id => [id, won ? source.reward?.(state.beaten, id, state.style?.bonus) : '']));
        const heading = { victory: 'You won!', defeat: 'Defeat', escaped: 'You got away' }[state.outcome];
        endTheme();
        const after = [source.ended?.(state, narration), source.adapt?.(state)].filter(Boolean).join(' ');
        const textFor = id => [narration, describeEnd(state), ...state.closing.map(({ text }) => text), after, growth.get(id)].filter(Boolean).join(' ');
        const again = source.sample ? [button('rc-back', 'fa-rotate-left', 'Fight again', begin)] : [];
        screen.showCover(heading, textFor(youId), ...again, leave());
        cast.cover(heading, textFor, true);
    }

    async function begin() {
        cast.cover('Reading the scene', 'Finding who is here and what they can do...');
        await askMotion({ showCover: screen.showCover, buttonClass: 'rc-back', setCalm: screen.setCalm });
        if (signal.aborted) return;
        showCover('Reading the scene', 'Finding who is here and what they can do...', leave());
        try {
            const scene = await source.setup();
            if (signal.aborted) return;
            themed = await startTheme(scene.enemies, {
                showCover: screen.showCover, buttonClass: 'rc-back', isClosed: () => signal.aborted, world: source.worldName, onTrack: cast.track,
            });
            if (signal.aborted) return;
            screen.reset();
            combat = createCombat(scene, source.players, source.difficulty, source.mods);
            screen.chat.paint(combat.state.party);
            flavour = [scene.narration || 'The battle begins!'];
            screen.render(combat.state);
            screen.hideCover();
            between = [];
            cast.begin(combat);
        } catch (error) {
            if (signal.aborted) return;
            console.warn('[Reading Room] Could not start the fight', error);
            screen.showCover('Could not start the fight', error.message || 'Something went wrong.', button('rc-back', 'fa-rotate-left', 'Try again', begin), leave());
            cast.cover('Could not start the fight', 'The host can try again.');
            return;
        }
        await play(combat.news(), between);
        while (!signal.aborted && !combat.state.outcome) await playRound();
    }

    screen.open();
    begin();
}
