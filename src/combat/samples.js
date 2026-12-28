// Fights for preview-combat.html, written in the same format the AI returns.
import { EFFECTS, TEAMS } from './sample-art.js';
import { BURNING_KING, FOES, GUARDS } from './sample-enemies.js';
import { sampleDifficulty, sampleReward, withFoes, withLevels } from './sample-levels.js';
import { SAMPLE_PLAYERS, showSamplePeople } from './sample-people.js';
import { sampleTalk } from './sample-talk.js';
import { readJudgement, readScene, readUpdate } from './scan.js';
import { withPictures } from '../pictures.js';

const move = (name, note, slot, kind, power, target, effect, status = '', uses) => ({ name, note, slot, kind, power, target, effect, status, uses });
const talk = (name, note, power = 'normal', target = 'enemy') => move(name, note, 'technique', 'act', power, target, '');

const PLAYERS = SAMPLE_PLAYERS;

const PARTY = [
    { name: 'SirIdle', color: '#a77bff', moves: [
        move('Slash', 'A clean sword cut.', 'attack', 'attack', 'normal', 'enemy', 'slash'),
        move('Rending Cut', 'Weaker, but leaves a wound.', 'attack', 'attack', 'light', 'enemy', 'claw', 'bleed'),
        move('Moon Cleave', 'A crescent that hits everyone.', 'skill', 'attack', 'heavy', 'enemies', 'Moon Cleave'),
        move('Shadow Bolt', 'Dark magic from range.', 'skill', 'attack', 'normal', 'enemy', 'shadow'),
        talk('Reason', 'Appeal to what they want.'),
        talk('Bow', 'A small show of respect.', 'light', 'enemies'),
        move('Focus', 'Hit harder for two rounds.', 'technique', 'buff', 'light', 'self', 'guard', 'empower'),
        move('Healing Potion', 'Heals or revives an ally.', 'item', 'heal', 'heavy', 'ally', 'heal', '', 2),
        move('Fire Flask', 'Burns the target.', 'item', 'attack', 'normal', 'enemy', 'fire', 'burn', 1),
    ] },
    { name: 'Mira', color: '#f2a7d8', moves: [
        move('Star Spark', 'A bolt of light.', 'attack', 'attack', 'normal', 'enemy', 'lightning'),
        move('Mend', 'Heals an ally.', 'skill', 'heal', 'normal', 'ally', 'heal'),
        talk('Sing', 'A soft old song.', 'light', 'enemies'),
    ] },
    { name: 'Noct', color: '#7fb0ff', moves: [
        move('Pistol Shot', 'Quick and precise.', 'attack', 'attack', 'normal', 'enemy', 'shot'),
        move('Pinning Shot', 'Can stop a foe acting.', 'skill', 'attack', 'light', 'enemy', 'shot', 'stun'),
        talk('Joke', 'Badly timed, oddly charming.'),
    ] },
    { name: 'Ash', color: '#a8ecff', moves: [
        move('Frost Lance', 'A shard of ice.', 'attack', 'attack', 'normal', 'enemy', 'ice'),
        move('Shield Bash', 'A heavy blunt hit.', 'attack', 'attack', 'heavy', 'enemy', 'smash'),
        talk('Stand Down', 'Lower the shield first.'),
    ] },
];

const FIGHTS = {
    king: {
        label: 'Boss: The King',
        scene: {
            narration: 'The King rises from his throne. The doors slam shut behind you.',
            look: { weather: 'none' },
            enemies: FOES.king,
        },
        next(state, memory) {
            const king = state.enemies.find(enemy => enemy.name === 'The King' && enemy.hp > 0 && !enemy.spared);
            if (king && king.hp < king.maxHp / 2 && !memory.enraged) {
                memory.enraged = true;
                return {
                    narration: 'The King laughs, and his crown catches fire.',
                    look: { weather: 'embers' },
                    changes: [BURNING_KING],
                };
            }
            if (king && !memory.guards) {
                memory.guards = true;
                return { narration: '"Guards!" Two armoured figures step out from behind the pillars.', joins: GUARDS };
            }
            return null;
        },
    },
    army: {
        label: 'Army: The Bone Legion',
        scene: {
            narration: 'The hill moves. It takes a moment to see that it is made of soldiers.',
            look: { weather: 'rain' },
            enemies: FOES.army,
        },
        next(state, memory) {
            if (state.round < 2 || memory.caller) return null;
            memory.caller = true;
            return {
                narration: 'The ranks part for a hooded figure holding a green flame.',
                joins: FOES.caller,
            };
        },
    },
    outlaws: {
        label: 'Shootout: Red Creek Gang',
        scene: {
            narration: 'Three shadows stretch down the empty street. Somebody closes a shutter.',
            look: { weather: 'dust' },
            enemies: FOES.outlaws,
        },
        next: () => null,
    },
};

// Keyword guesswork standing in for the AI's judgement of a written action.
function guessMove(action) {
    const everyone = /everyone|all of them|them all/i.test(action) ? 'enemies' : 'enemy';
    const impossible = /instant|one.?shot|kill|erase|delete|destroy everything/i.test(action);
    const power = impossible ? 'light' : /all my|everything|charge|leap|risk|full force/i.test(action) ? 'heavy' : 'normal';
    if (/talk|ask|tell|beg|joke|sing|bow|hug|smile|compliment|apolog|convince|friend/i.test(action)) return { move: talk(action, '', power, everyone) };
    if (/heal|mend|cure|restore/i.test(action)) return { move: move(action, '', 'skill', 'heal', power, 'ally', 'heal') };
    const effects = [[/shoot|gun|shot|arrow|bow/i, 'shot'], [/fire|burn|flame|explo/i, 'fire'], [/lightning|thunder|shock/i, 'lightning'], [/ice|frost|freez/i, 'ice'], [/shadow|dark|curse/i, 'shadow'], [/claw|bite|scratch/i, 'claw'], [/punch|kick|smash|throw|slam/i, 'smash']];
    const effect = effects.find(([pattern]) => pattern.test(action))?.[1] ?? 'slash';
    return { move: move(action, '', 'skill', 'attack', power, everyone, effect, effect === 'fire' ? 'burn' : '') };
}

export const SAMPLE_LIST = Object.entries(FIGHTS).map(([id, fight]) => ({ id, label: fight.label }));

export function sampleFight(id) {
    const fight = FIGHTS[id];
    const players = withLevels(PLAYERS);
    showSamplePeople();
    let memory = {};
    return {
        players,
        youId: 'siridle',
        sample: true,
        difficulty: sampleDifficulty(),
        talk: sampleTalk(PLAYERS, 'siridle'),
        reward: beaten => sampleReward(players[0], beaten),
        async setup() {
            memory = {};
            const scene = readScene({ ...fight.scene, players: PARTY, teams: TEAMS, effects: EFFECTS });
            return { ...scene, enemies: await withPictures(withFoes(scene.enemies)) };
        },
        async update(state) {
            const update = readUpdate(fight.next(state, memory) ?? {});
            return { ...update, joins: await withPictures(update.joins) };
        },
        async judge(player, action) {
            return readJudgement(guessMove(action));
        },
    };
}
