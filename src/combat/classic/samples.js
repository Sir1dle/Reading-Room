// Fights for preview-combat.html, written in the same format the AI returns.
import { EFFECTS, TEAMS } from '../sample-art.js';
import { BURNING_KING, FOES, GUARDS } from '../sample-enemies.js';
import { sampleDifficulty, sampleReward, withFoes, withLevels } from '../sample-levels.js';
import { SAMPLE_PLAYERS, showSamplePeople } from '../sample-people.js';
import { sampleTalk } from '../sample-talk.js';
import { readDuel, readJudgement, readScene, readUpdate } from './scan.js';
import { withPictures } from '../../pictures.js';

const move = (name, note, slot, kind, power, target, effect, status = '', uses) => ({ name, note, slot, kind, power, target, effect, status, uses });

const PLAYERS = SAMPLE_PLAYERS;

const PARTY = [
    { name: 'SirIdle', color: '#a98bff', moves: [
        move('Slash', 'A clean sword cut.', 'attack', 'attack', 'normal', 'enemy', 'slash'),
        move('Rending Cut', 'Leaves a bleeding wound.', 'attack', 'attack', 'light', 'enemy', 'claw', 'bleed'),
        move('Moon Cleave', 'A crescent that hits everyone.', 'skill', 'attack', 'heavy', 'enemies', 'Moon Cleave'),
        move('Shadow Bolt', 'Dark magic from range.', 'skill', 'attack', 'normal', 'enemy', 'shadow'),
        move('Focus', 'Hit harder for two rounds.', 'skill', 'buff', 'normal', 'self', 'guard', 'empower'),
        move('Healing Potion', 'Heals or revives an ally.', 'item', 'heal', 'heavy', 'ally', 'heal', '', 2),
        move('Fire Flask', 'Burns the target.', 'item', 'attack', 'normal', 'enemy', 'fire', 'burn', 1),
    ] },
    { name: 'Mira', color: '#f2a7d8', moves: [
        move('Star Spark', 'A bolt of light.', 'attack', 'attack', 'normal', 'enemy', 'lightning'),
        move('Mend', 'Heals an ally.', 'skill', 'heal', 'normal', 'ally', 'heal'),
    ] },
    { name: 'Noct', color: '#7fb0ff', moves: [
        move('Pistol Shot', 'Quick and precise.', 'attack', 'attack', 'normal', 'enemy', 'shot'),
        move('Pinning Shot', 'Can stop a foe acting.', 'skill', 'attack', 'light', 'enemy', 'shot', 'stun'),
    ] },
    { name: 'Ash', color: '#a8ecff', moves: [
        move('Frost Lance', 'A shard of ice.', 'attack', 'attack', 'normal', 'enemy', 'ice'),
        move('Shield Bash', 'Heavy blunt hit.', 'attack', 'attack', 'heavy', 'enemy', 'smash'),
    ] },
];

const THRONE = {
    html: '<b class="w"></b><i></i><i></i><i></i><i></i><u></u>',
    css: 'body{background:radial-gradient(ellipse at 50% 35%,#4a1420,#1a080e 55%,#080406)}i{position:absolute;top:0;bottom:22%;width:7%;background:linear-gradient(90deg,#0c0608,#3a1a20 45%,#0c0608)}i:nth-of-type(1){left:6%}i:nth-of-type(2){left:22%;opacity:.7}i:nth-of-type(3){right:22%;opacity:.7}i:nth-of-type(4){right:6%}.w{position:absolute;left:41%;top:4%;width:18%;height:46%;border-radius:50% 50% 0 0;background:repeating-linear-gradient(90deg,#0006 0 3px,transparent 3px 33.3%),linear-gradient(#b03a4c,#4a1220);opacity:.55;box-shadow:0 0 90px #b03a4c}u{position:absolute;left:0;right:0;bottom:0;height:24%;background:linear-gradient(90deg,transparent 38%,#6b1626 42% 58%,transparent 62%),linear-gradient(#1c0d10,#070304)}',
};
const FIELD = {
    html: '<b></b><i></i><u></u>',
    css: 'body{background:linear-gradient(#141c1a,#3b4a35 48%,#7a6a3c 60%,#12150e 61%,#070906)}b{position:absolute;left:68%;top:12%;width:90px;height:90px;border-radius:50%;background:#e8d9a0;opacity:.45;box-shadow:0 0 90px #e8d9a0}i{position:absolute;left:0;right:0;top:44%;height:18%;background:#1a2119;clip-path:polygon(0 60%,12% 25%,25% 55%,40% 10%,55% 50%,70% 20%,85% 55%,100% 30%,100% 100%,0 100%)}u{position:absolute;left:0;right:0;top:50%;height:14%;background:repeating-linear-gradient(94deg,transparent 0 46px,#0a0d09 46px 49px)}',
};
const TOWN = {
    html: '<b></b><i></i><i></i><u></u>',
    css: 'body{background:linear-gradient(#2a1626,#8a3d2c 40%,#d98a45 58%,#3a2016 59%,#130a07)}b{position:absolute;left:44%;top:34%;width:150px;height:150px;border-radius:50%;background:#ffd58a;opacity:.7;box-shadow:0 0 120px #ffb35a}i{position:absolute;bottom:34%;width:32%;height:52%;background:repeating-linear-gradient(#0000 0 26px,#0003 26px 28px),#1c0f0d;clip-path:polygon(0 22%,30% 22%,30% 0,72% 0,72% 30%,100% 30%,100% 100%,0 100%)}i:nth-of-type(1){left:0}i:nth-of-type(2){right:0;scale:-1 1}u{position:absolute;left:0;right:0;bottom:0;height:36%;background:linear-gradient(#5a3420,#150b07)}',
};

const FIGHTS = {
    king: {
        label: 'Boss: The King',
        scene: {
            narration: 'The King rises from his throne. The doors slam shut behind you.',
            look: { title: 'The King', place: 'The Crimson Throne', layout: 'boss', frame: 'ornate', weather: 'dust', backdrop: THRONE },
            enemies: FOES.king,
        },
        next(state, memory) {
            const king = state.enemies.find(enemy => enemy.name === 'The King');
            if (king?.hp > 0 && king.hp < king.maxHp / 2 && !memory.enraged) {
                memory.enraged = true;
                return {
                    narration: 'The King laughs, and his crown catches fire.',
                    look: { title: 'The King Unbound', weather: 'embers' },
                    changes: [BURNING_KING],
                };
            }
            if (!memory.guards) {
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
            look: { title: 'The Bone Legion', place: 'Hollow Field', layout: 'swarm', frame: 'sharp', weather: 'rain', backdrop: FIELD },
            enemies: FOES.army,
        },
        next(state, memory) {
            if (state.round < 2 || memory.caller) return null;
            memory.caller = true;
            return {
                narration: 'The ranks part for a hooded figure holding a green flame.',
                look: { title: 'The Gravecaller' },
                joins: FOES.caller,
            };
        },
    },
    outlaws: {
        label: 'Shootout: Red Creek Gang',
        scene: {
            narration: 'Three shadows stretch down the empty street. Somebody closes a shutter.',
            look: { title: 'Red Creek Gang', place: 'Main Street, sundown', layout: 'line', frame: 'soft', weather: 'dust', backdrop: TOWN },
            enemies: FOES.outlaws,
        },
        next: () => null,
    },
};

// Keyword guesswork standing in for the AI's judgement of a written attack.
function guessMove(action) {
    const effects = [[/shoot|gun|shot|arrow|bow/i, 'shot'], [/fire|burn|flame|explo/i, 'fire'], [/lightning|thunder|shock/i, 'lightning'], [/ice|frost|freez/i, 'ice'], [/shadow|dark|curse/i, 'shadow'], [/claw|bite|scratch/i, 'claw'], [/punch|kick|smash|throw|slam/i, 'smash']];
    const effect = effects.find(([pattern]) => pattern.test(action))?.[1] ?? 'slash';
    const impossible = /instant|one.?shot|kill|erase|delete|destroy everything/i.test(action);
    const power = impossible ? 'light' : /all my|everything|charge|leap|risk|full force/i.test(action) ? 'heavy' : 'normal';
    return { move: move(action, '', 'attack', 'attack', power, /everyone|all of them|them all/i.test(action) ? 'enemies' : 'enemy', effect, effect === 'fire' ? 'burn' : '') };
}

export const SAMPLE_LIST = Object.entries(FIGHTS).map(([id, fight]) => ({ id, label: fight.label }));

// Two players against each other, for preview-shared.html.
export function sampleDuel(ids) {
    showSamplePeople();
    return {
        players: withLevels(PLAYERS).filter(player => ids.includes(player.id)),
        difficulty: '',
        async setup() {
            return readDuel({ narration: 'The King leans forward. Nobody told him there would be a show.', look: { place: 'The Crimson Throne', weather: 'dust', backdrop: THRONE }, players: PARTY.filter(({ name }) => PLAYERS.some(player => player.name === name && ids.includes(player.id))), effects: EFFECTS });
        },
        async update(state) {
            return { ...readUpdate({ narration: `Round ${state.round} ends. In a real duel, the AI tells the story of the round here.` }), joins: [], changes: [] };
        },
        async judge(player, action) {
            return readJudgement(guessMove(action));
        },
    };
}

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
            const update = readUpdate(fight.next(state, memory) ?? { narration: `Round ${state.round} ends. In a real fight, the AI tells the story of the round here.` });
            return { ...update, joins: await withPictures(update.joins) };
        },
        async judge(player, action) {
            return readJudgement(guessMove(action));
        },
    };
}
