// Fight ideas that change how a fight opens, turns or ends: sneaking up on someone, a boss with a second form, and running away.
// Each call makes a fresh mod, because it remembers things for one fight only.
import { FALLBACK, HOW } from './chase.js';
import { isEnemy, isUp } from './habits.js';
import { mostChosen } from './moments.js';

const standing = state => state.party.filter(isUp);
const idsOf = units => units.map(unit => unit.id);
const namesOf = units => units.map(unit => unit.name).join(' and ');

// Stealth openings
const SNEAK_VOTE_SECONDS = 12;
// How often and how long they look up, how early you notice, and how many seconds of moving it takes to reach them.
const EYES = {
    careless: { seconds: 14, times: 3, length: 1, warn: 0.8, hold: 4.5 },
    watchful: { seconds: 16, times: 4, length: 1.3, warn: 0.5, hold: 5.5 },
};
const FIRST_LOOK = 1.5;

// The moments they look up, each somewhere in its own part of the time, so they never overlap.
export function planLooks({ seconds, times, length, warn }, random = Math.random) {
    const part = (seconds - FIRST_LOOK - 1) / times;
    return Array.from({ length: times }, (_, index) => {
        const from = FIRST_LOOK + part * index + warn + random() * (part - warn - length);
        return [from, from + length].map(value => Math.round(value * 10) / 10);
    });
}

export function stealthMod(random = Math.random) {
    return {
        id: 'stealth', order: 5,
        traits: {
            enemy: {
                senses: {
                    about: 'whether the party could creep up on them at the very start of this fight: "facing" if they already see, talk to or fight the party, "careless" if they have no idea and are easy to surprise, "watchful" if they have no idea but are trained or on guard, "always" if nobody can ever surprise them, because of their senses, powers or experience.',
                    options: ['facing', 'careless', 'watchful', 'always'], fallback: 'facing',
                },
            },
        },
        start({ state, ask, say, affect }) {
            const senses = state.enemies.map(enemy => enemy.traits?.senses ?? 'facing');
            if (!senses.length || senses.includes('facing')) return;
            const [first] = state.enemies;
            const asked = idsOf(standing(state));

            function caught(enemy, text) {
                standing(state).forEach(unit => affect(unit, 'stun'));
                say(enemy, `${text} They strike first!`, 'bad');
            }

            function settleSneak({ answers, caught: seen = [] }) {
                if (seen.length) {
                    caught(first, `${namesOf(state.party.filter(unit => seen.includes(unit.id)))} got caught.`);
                    return;
                }
                // Whoever never moved is not looking at the fight, so they do not hold the others back.
                const moved = [...answers.values()].filter(({ count }) => count > 0);
                if (!moved.length || moved.some(({ count }) => count < 100)) {
                    say(first, 'It took too long. The moment is gone, and the fight starts face to face.');
                    return;
                }
                state.enemies.forEach(enemy => affect(enemy, 'stun'));
                say(first, 'Nobody noticed a thing. The first round is yours!', 'good');
            }

            ask({
                moment: {
                    kind: 'choice', title: 'They have not seen you', text: `${state.enemies.length > 1 ? 'They have' : `${first.name} has`} no idea you are here. Sneak up and the first round is free. Get caught and it is theirs.`, color: first.color ?? '',
                    seconds: SNEAK_VOTE_SECONDS, asked, waiting: 'Your friends are deciding...', options: [{ id: 'sneak', label: 'Sneak up on them' }, { id: 'front', label: 'Walk right in' }],
                },
                settle({ answers }) {
                    if (mostChosen(answers) !== 'sneak') return;
                    const aware = state.enemies.find(enemy => enemy.traits.senses === 'always');
                    if (aware) {
                        caught(aware, `${aware.name} knew you were there the whole time.`);
                        return;
                    }
                    const eyes = EYES[senses.includes('watchful') ? 'watchful' : 'careless'];
                    ask({
                        moment: {
                            kind: 'sneak', title: 'Sneak', text: 'Hold to move. Let go before they look.', color: first.color ?? '', seconds: eyes.seconds, asked, waiting: 'Your friends are sneaking...',
                            looks: planLooks(eyes, random), warn: eyes.warn, hold: eyes.hold,
                        },
                        settle: settleSneak,
                    });
                },
            });
        },
    };
}

// Boss phases
const PHASE_AT = 0.5;
const PHASE_TRIES = 3;

export function phasesMod() {
    // Bosses under half health whose new form the AI still has to write, with how often it was asked.
    const due = new Map();
    const done = new Map();
    return {
        id: 'phases', order: 77,
        traits: {
            enemy: {
                form: {
                    about: 'the name of the stronger form a boss takes on when the fight turns against them, such as "True Form". Only for a boss who really has one in the work they come from, or whose change the story has set up or clearly allows. Leave it empty for everyone else, and for a form they are already in.',
                    max: 50, fallback: '',
                },
            },
        },
        round({ state, say }) {
            for (const enemy of state.enemies) {
                if (enemy.kind !== 'boss' || !enemy.traits?.form || !isUp(enemy) || enemy.hp > enemy.maxHp * PHASE_AT || due.has(enemy) || done.has(enemy)) continue;
                due.set(enemy, 0);
                say(enemy, `Something about ${enemy.name} is changing...`, 'bad');
            }
        },
        // Added to what the AI is asked at the end of the round, so a new form needs no request of its own.
        wants() {
            const asking = [...due].filter(([enemy, tries]) => isUp(enemy) && tries < PHASE_TRIES).map(([enemy]) => enemy);
            asking.forEach(enemy => due.set(enemy, due.get(enemy) + 1));
            return asking.map(enemy => `\n\n<transformation>
This is a real turning point: ${enemy.name} is under half health and now takes on this form: ${enemy.traits.form}.
Tell the change in the narration. Add ${enemy.name} to "changes" under exactly that name, with "form" (the name of the form), a new "color", 4 to 6 new "moves" that only this form has, one of them heavy with its own animation in "effects", and "picture" showing the new form.
Change "look" as well, so the place shows what just happened to it. Stay true to how this form is in the work they come from.
</transformation>`).join('');
        },
        changed({ enemy, change, state, say, affect }) {
            if (!due.has(enemy) || !change.moves.length) return;
            due.delete(enemy);
            const form = change.form || enemy.traits.form;
            done.set(enemy, form);
            enemy.statuses = [];
            affect(enemy, 'empower');
            state.phase = { enemyId: enemy.id, form, picture: change.picture };
            say(enemy, `${enemy.name} transforms: ${form}!`, 'bad');
        },
        closing: () => [...done].map(([enemy, form]) => ({ text: '', fact: `During the fight ${enemy.name} took on another form: ${form}.` })),
    };
}

// Chases
const RUN_SECONDS = 10;
const RUN_REST = 3;
const OBSTACLE_SECONDS = { slow: 11, normal: 9, fast: 7 };
const HEAD_START = { slow: 1, normal: 0, fast: -1 };
const AWAY_AT = 1;
const CAUGHT_AT = -2;
const NO_ANSWER = -0.5;
const TRAP_HURT = 0.06;
const CAUGHT_HURT = 0.1;
const RUN = { name: 'Run for it', note: 'The whole party tries to get away.', slot: 'flee', kind: 'flee', power: 'normal', target: 'self', effect: '', status: '', uses: -1 };

export function chaseMod() {
    let last = -Infinity;
    let away = false;

    return {
        id: 'chase', order: 87,
        traits: { enemy: { chase: { about: 'how fast they are when someone runs from them. Go by their body, powers and what they ride.', options: ['slow', 'normal', 'fast'], fallback: 'normal' } } },
        start: ({ state, give }) => state.party.forEach(unit => give(unit, RUN)),
        used({ event, state, ask, say, hurt, escape }) {
            const { actor, move } = event;
            if (move.kind !== 'flee' || isEnemy(actor)) return;
            if (state.round - last < RUN_REST) {
                say(actor, 'They are watching for that now. There is no way out yet.');
                return;
            }
            last = state.round;

            const hunters = () => state.enemies.filter(isUp);
            const speeds = hunters().map(enemy => enemy.traits?.chase ?? 'normal');
            const speed = ['fast', 'normal', 'slow'].find(name => speeds.includes(name)) ?? 'normal';
            let lead = HEAD_START[speed];

            // Pain slows people down, but nobody falls while running.
            const sting = (unit, part) => hurt(unit, Math.min(unit.hp - 1, Math.round(unit.maxHp * part)));

            function end() {
                const [hunter] = hunters();
                if (!hunter || !standing(state).length) return;
                if (lead >= AWAY_AT) {
                    away = true;
                    escape();
                    say(actor, 'You lost them. You got away!', 'good');
                    return;
                }
                standing(state).forEach(unit => sting(unit, CAUGHT_HURT));
                say(actor, `${hunter.name} caught up with you. The fight goes on!`, 'bad');
            }

            function next(obstacles) {
                const [obstacle, ...rest] = obstacles;
                if (!obstacle || lead <= CAUGHT_AT) {
                    end();
                    return;
                }
                const options = [...obstacle.options].sort(() => Math.random() - 0.5).map((option, index) => ({ ...option, id: `way${index}` }));
                ask({
                    moment: {
                        kind: 'choice', title: 'Run!', text: obstacle.text, color: actor.color ?? '', seconds: OBSTACLE_SECONDS[speed], asked: idsOf(standing(state)), waiting: 'Your friends are running...',
                        options: options.map(({ id, label }) => ({ id, label })),
                    },
                    settle({ asked, answers }) {
                        const chosen = asked.map(id => ({ unit: state.party.find(unit => unit.id === id), option: options.find(({ id: way }) => way === answers.get(id)?.option) })).filter(({ unit }) => unit);
                        const gained = chosen.length ? chosen.reduce((sum, { option }) => sum + (option ? HOW[option.how] : NO_ANSWER), 0) / chosen.length : NO_ANSWER;
                        lead += gained;
                        chosen.filter(({ option }) => option?.how === 'trap').forEach(({ unit }) => sting(unit, TRAP_HURT));
                        // Everyone who took the same way reads what came of it once.
                        for (const option of options) {
                            const takers = chosen.filter(item => item.option === option).map(({ unit }) => unit);
                            if (takers.length) say(takers[0], `${chosen.length > 1 ? `${namesOf(takers)}: ` : ''}${option.then}`, option.how === 'trap' ? 'bad' : option.how === 'clean' ? 'good' : '');
                        }
                        if (chosen.some(({ option }) => !option)) say(actor, 'A moment of doubt, and they are closer.', 'bad');
                        next(rest);
                    },
                });
            }

            function run() {
                say(actor, 'You turn and run!');
                ask({ prepare: source => source.chase?.(state), settle: ({ made }) => next(made ?? FALLBACK()) });
            }

            const others = standing(state).filter(unit => unit !== actor);
            if (!others.length) {
                run();
                return;
            }
            ask({
                moment: {
                    kind: 'choice', title: 'Run for it?', text: `${actor.name} wants to run. It only works if you all go.`, color: actor.color ?? '', seconds: RUN_SECONDS, asked: idsOf(others), waiting: 'Your friends are deciding...',
                    options: [{ id: 'run', label: 'Run' }, { id: 'stay', label: 'Stay and fight' }],
                },
                settle({ answers }) {
                    if (mostChosen(new Map([...answers, [actor.id, { option: 'run' }]])) === 'run') run();
                    else say(actor, 'The others want to stay and fight.');
                },
            });
        },
        closing: () => (away ? [{ text: '', fact: 'The party ran from the fight and shook them off after a chase. Whoever they ran from is still out there.' }] : []),
    };
}
