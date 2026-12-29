import { createTalk } from './chat.js';
import { createTable, friendsFor } from './table.js';
import { askAI, fullPicture, getCardText, getOpenCard, getPersona, getPersonaDescription, getStory } from '../host.js';
import { getDifficulty, isAdaptive } from '../ideas.js';
import { readMentioned } from '../lorebooks.js';
import { noteCardKind, withPictures } from '../pictures.js';
import { earnGrowth, fightLevels } from '../world.js';
import { rollOf } from '../story/self.js';
import { adapt } from './adaptive.js';
import { chasePrompt, readChase } from './chase.js';
import { isBeyond } from './levels.js';
import { fightMods } from './mods.js';
import { evolvePrompt, readEvolution } from './signature.js';
import { traitRules } from './traits.js';
import { DUEL_UPDATE, duelPrompt, judgePrompt, readDuel, readJudgement, readUpdate, updatePrompt } from './classic/scan.js';

const CARD_MAX = 20000;
const SOLO_ID = 'you';
// The other fight ideas are about enemies the AI plays.
const DUEL_MODS = ['tiers', 'limbs'];

const solo = () => [{ id: SOLO_ID, ...getPersona(), description: getPersonaDescription() }];

// Those of "people" who fight, with their levels and rolls. "ids" also gives their order.
function readFighters(people, ids, youId, tracker) {
    const own = people.find(player => player.id === youId);
    const { player: ownLevels, world } = fightLevels(own.name);
    // Friends without a level start at the host's, but the hidden level stays with whoever found it.
    const start = isBeyond(ownLevels) ? 1 : ownLevels.level;
    const players = ids.map(id => people.find(player => player.id === id)).filter(Boolean).map(player => ({
        id: player.id, name: player.name, avatar: player.avatar, art: fullPicture(player.avatar), credit: player.credit, description: player.description, roll: rollOf(player.name, tracker),
        ...(player === own ? ownLevels : fightLevels(player.name, start).player),
    }));
    return { players, world, start };
}

// Two players against each other, always turn-based. "pair" holds their ids. Everyone else in the room watches.
export function chatDuel({ records = () => '', tracker = null, people, youId, talk, channel, pair }) {
    const here = [youId, ...friendsFor(channel, youId).map(({ id }) => id)];
    if (!pair.every(id => here.includes(id))) throw new Error('One of the two is not here anymore.');
    // The host's own fighter stands on the near side of their screen.
    const { players, world } = readFighters(people, pair[1] === youId ? [...pair].reverse() : pair, youId, tracker);
    const mods = fightMods().filter(({ id }) => DUEL_MODS.includes(id));
    const table = createTable({ channel, mode: 'classic', youId });
    return {
        players, people, youId, talk, table, difficulty: '', mods, worldName: world?.name ?? '',
        async setup() {
            const story = getStory();
            if (!story) throw new Error('Open a chat with a scene in it first.');
            return readDuel(await askAI('fight', duelPrompt({ story, card: getCardText(CARD_MAX), people: records(), players, world })));
        },
        async update(state, facts) {
            return { ...readUpdate(await askAI('fight', updatePrompt(state, facts, world) + DUEL_UPDATE)), joins: [], changes: [] };
        },
        async judge(player, action, state) {
            return readJudgement(await askAI('fight', judgePrompt(player, action, { ...state, enemies: state.duel.units.filter(unit => unit.id !== player.id) }, world)));
        },
    };
}

// A fight scanned from the open chat, using the prompts of the chosen mode. "records" gives what the stats say about the characters.
// "tracker" is the stats as they stand now, for ideas that carry the story into the fight.
// "people" are those in the room and "channel" carries the fight to them. Without them the player fights alone.
export function chatFight({ id: mode, scan }, { records = () => '', book = [], tracker = null, lasting = () => 0, people = solo(), youId = SOLO_ID, talk = createTalk(youId), channel = null, onFear } = {}) {
    const table = channel && friendsFor(channel, youId).length ? createTable({ channel, mode, youId }) : null;
    const present = table ? table.ids() : channel?.isDead?.(youId) ? [] : [youId];
    const difficulty = getDifficulty();
    const { players, world, start } = readFighters(people, people.map(({ id }) => id).filter(id => present.includes(id)), youId, tracker);
    const mods = fightMods({ book, lasting, tracker, players: people.filter(({ id }) => present.includes(id)), onFear });
    // What enemies are based on. Those who join later are read from the same material.
    let source = {};
    return {
        players, people, youId, talk, table, difficulty, mods,
        async setup() {
            if (!players.length) throw new Error('Nobody is here to fight.');
            const story = getStory();
            if (!story) throw new Error('Open a chat with a scene in it first.');
            const lore = await readMentioned(getOpenCard(), story).catch(() => '');
            source = { story, card: getCardText(CARD_MAX), people: [records(), lore].filter(Boolean).join('\n\n') };
            const scene = scan.readScene(await askAI('fight', scan.scenePrompt({ ...source, players, world, difficulty }) + traitRules(mods) + mods.map(mod => mod.brings?.() ?? '').join('')), mods);
            noteCardKind(scene.card);
            return { ...scene, enemies: await withPictures(scene.enemies) };
        },
        async update(state, facts) {
            const update = scan.readUpdate(await askAI('fight', scan.updatePrompt(state, facts, world, source) + traitRules(mods) + mods.map(mod => mod.wants?.() ?? '').join('')), mods);
            return { ...update, joins: await withPictures(update.joins, state.enemies) };
        },
        async judge(player, action, state) {
            return scan.readJudgement(await askAI('fight', scan.judgePrompt(player, action, state, world)));
        },
        // The way out when the party runs, see turns.js. Null when the AI wrote nothing useful.
        chase: async state => readChase(await askAI('fight', chasePrompt(state, source))),
        // A move that was used often enough, see signature.js. Null when the AI wrote nothing useful.
        evolve: async (unit, move, item) => readEvolution(await askAI('fight', evolvePrompt({ name: unit.name, description: players.find(({ id }) => id === unit.id)?.description }, move, item, source)), move.name),
        worldName: world?.name ?? '',
        // Sets the difficulty of the next fight, see adaptive.js.
        adapt: isAdaptive() ? adapt : null,
        reward: (beaten, id = youId, bonus = 0) => earnGrowth(people.find(player => player.id === id)?.name ?? players.find(player => player.id === id).name, beaten, start, bonus),
    };
}
