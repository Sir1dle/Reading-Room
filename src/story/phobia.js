// Phobias: a secret fear that weakens a player while it is near. Only that player and the AI ever get to read it.
// "fear" on a player is undefined until they answered, and empty when they have none. The fight side is in combat/fear.js.
import { isOn } from '../ideas.js';
import { cleanWords } from '../net/clean.js';
import { list, text } from '../reply.js';
import { getSettings, saveSettings } from '../settings.js';
import { extra, playerIn, same } from './record.js';

export const MAX_FEAR = 120;
// How many replies someone stays shaken, the one in which it appeared included.
const LASTS = 2;

// What you answered last time, kept on your own device only.
const keyOf = name => name.trim().toLowerCase();
export function savedFear(name) {
    const { fears } = getSettings();
    return Object.hasOwn(fears, keyOf(name)) ? fears[keyOf(name)] : '';
}
export const isCovered = name => getSettings().coveredFears.includes(keyOf(name));
export function keepFear(name, fear, covered = false) {
    const settings = getSettings();
    settings.fears[keyOf(name)] = text(fear, MAX_FEAR);
    settings.coveredFears = settings.coveredFears.filter(key => key !== keyOf(name));
    if (covered) settings.coveredFears.push(keyOf(name));
    saveSettings();
}

// Things that can really turn up in a scene, whatever the setting.
export const FEARS = [
    'Spiders', 'Snakes', 'Rats', 'Dogs', 'Birds', 'Wasps and bees', 'Moths', 'Worms and maggots', 'Horses', 'Cats',
    'Deep water', 'Heights', 'Total darkness', 'Being locked in', 'Tight spaces', 'Wide open spaces', 'Being buried alive', 'Fire', 'Thunder and lightning', 'Thick fog',
    'Blood', 'Needles', 'Sharp blades', 'Corpses', 'Bones and skulls', 'Rotting food', 'Vomit', 'Clusters of small holes',
    'Clowns', 'Dolls', 'Masks', 'Mirrors', 'Statues that seem to watch', 'Crowds', 'Being stared at', 'Being touched by strangers', 'Being left alone', 'Doctors',
    'Loud bangs', 'Bells', 'Whispering voices', 'Complete silence', 'Children singing', 'Ghosts', 'Being tied up', 'Drowning', 'Graveyards', 'Old portraits',
];
export function randomFear(last = '', random = Math.random) {
    const left = FEARS.filter(fear => fear !== last);
    return left[Math.floor(random() * left.length)];
}

// Others only ever get to know "answered".
export function answerFear(player, fear) {
    player.fear = cleanWords(fear, MAX_FEAR);
    player.answered = true;
}

export const fearful = players => players.filter(({ fear }) => fear);
export const describeFears = players => fearful(players).map(({ name, fear }) => `${name}: ${fear}`).join('\n');
export const isAfraid = (tracker, name) => isOn('phobias') && Boolean(tracker?.afraid?.some(({ who }) => same(who, name)));
// Those whose fear showed up in the reply these stats belong to.
export const scaredNow = tracker => (isOn('phobias') ? (tracker?.afraid ?? []).filter(({ left }) => left === LASTS).map(({ who }) => who) : []);

export const phobiaExtra = extra({
    id: 'phobias', key: 'afraid', start: [],
    asks: ({ players }) => fearful(players).length > 0,
    format: '"afraid":[""]',
    rules: ({ players }) => `"afraid" names the players whose secret phobia is really there in the latest reply, close enough to see, hear or feel. Talking about it or something that only resembles it does not count. Leave it out when nobody's is. Never mention a phobia in any other field, because the other players can read those. The phobias are:\n${describeFears(players)}`,
    read(raw, before, { players }) {
        const now = [...new Set(list(raw).map(name => playerIn(fearful(players), name)).filter(Boolean))];
        const still = before.filter(({ who, left }) => left > 1 && !now.includes(who)).map(({ who, left }) => ({ who, left: left - 1 }));
        return [...still, ...now.map(who => ({ who, left: LASTS }))];
    },
});

export const phobiaNote = ({ players, tracker }) => {
    const fears = describeFears(players);
    if (!fears) return '';
    const shaken = fearful(players).filter(({ name }) => isAfraid(tracker, name)).map(({ name }) => name);
    return `[Secret phobias. The other players do not know about these, so never name one as a phobia or explain it:
${fears}
Now and then, when the scene allows it, let one of them really appear, without pointing at who it is meant for. Not in every reply, and never all at once. Describe the thing itself and what it does, and leave how the player reacts to them.${shaken.length ? `\nStill shaken by it: ${shaken.join(', ')}. What they try goes a little worse than usual, and nobody is told why.` : ''}]`;
};
