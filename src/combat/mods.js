// Every idea that changes the rules of a fight. rules.js runs them in their own order, whatever the order here.
import { isOn } from '../ideas.js';
import { codexMod } from '../story/codex.js';
import { tierMod } from '../tiers.js';
import { clashMod, finalWordsMod, lastStandMod, mercyMod } from './drama.js';
import { bluffMod, limbsMod, limitMod, styleMod } from './feats.js';
import { phobiaMod } from './fear.js';
import { friendlyMod, learningMod, limiterMod, weaponMod } from './habits.js';
import { breakingMod, corruptionMod, keepsakesMod, oathsMod, scarsMod, trustMod } from './heart.js';
import { signatureMod } from './signature.js';
import { chaseMod, phasesMod, stealthMod } from './turns.js';

// "book" is what the players know about everyone, see story/codex.js. "lasting" counts someone's wounds that never heal, see fate.js. "tracker" is the stats when the fight starts.
// "players" are those in the room with their phobias, and "onFear" gets the id of whoever has to face theirs.
export const fightMods = ({ book = [], lasting, tracker = null, players = [], onFear = () => {} } = {}) => [
    tierMod, codexMod(book), limiterMod(), learningMod(), weaponMod(), friendlyMod(), limbsMod(), bluffMod(), limitMod(), styleMod(),
    clashMod(), finalWordsMod(), mercyMod(), lastStandMod(lasting), stealthMod(), phasesMod(), chaseMod(),
    scarsMod(tracker), oathsMod(tracker), corruptionMod(tracker), trustMod(tracker), breakingMod(tracker), keepsakesMod(tracker), signatureMod(tracker),
    phobiaMod({ players, tracker, onFear }),
].filter(({ id }) => isOn(id));
