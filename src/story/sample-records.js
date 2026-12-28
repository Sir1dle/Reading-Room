// What the pretend AI knows about everyone in the sample story, in the format a real one returns.
const pairs = (key, rows) => rows.map(([name, value]) => ({ name, [key]: value }));
const attributes = (...values) => pairs('value', ['Physique', 'Agility', 'Endurance', 'Perception', 'Intellect', 'Presence'].map((name, index) => [name, values[index]]));
const skills = (...rows) => pairs('level', rows);
const abilities = (...rows) => rows.map(([name, about, cost]) => ({ name, about, cost }));
const bars = (...rows) => rows.map(([name, value, max = 100]) => ({ name, value, max }));

const RECORDS = [
    {
        name: 'SirIdle', title: 'Wandering Swordsman', race: 'Human', age: '24', affiliation: 'Independent',
        bars: bars(['Health', 100], ['Energy', 90], ['Resolve', 80], ['Focus', 92], ['Aether', 33, 60]),
        attributes: attributes(78, 86, 72, 91, 88, 74),
        skills: skills(['Blade', 8], ['Investigation', 7], ['Negotiation', 6], ['Survival', 5], ['Arcana', 4]),
        abilities: abilities(['Moon Cleave', 'One wide crescent of light that reaches everyone in front of him.', '20 Aether'], ['Shadow Bolt', 'Throws a piece of his own shadow, which takes a while to grow back.', '12 Aether'], ['Still Water', 'Stops moving completely, and sees the next strike before it comes.', '15 Focus']),
        body: 'Good', rest: 'Adequate', mood: 'calm', look: 'rain-soaked grey coat', items: ['Borrowed blade', 'Healing Potion', 'Fire Flask', 'Unsigned invitation'],
        social: { reputation: 'Unknown', influence: 'Minimal', notoriety: 'None' },
    },
    {
        name: 'Mira', title: 'Dreaming Healer', race: 'Human', age: '22', affiliation: 'Order of the Lantern',
        bars: bars(['Health', 85], ['Energy', 95], ['Resolve', 70], ['Focus', 78], ['Aether', 118, 140]),
        attributes: attributes(41, 58, 63, 84, 90, 82),
        skills: skills(['Healing', 9], ['Dream Reading', 8], ['Song', 6], ['Herbs', 6], ['Staff', 3]),
        abilities: abilities(['Mend', 'Closes a wound by singing to it.', '15 Aether'], ['Star Spark', 'A bolt of light that never misses in the dark.', '8 Aether'], ['Foresight', 'Dreams of a place the night before she sees it.', 'A night\'s sleep']),
        body: 'Good', rest: 'Restless', mood: 'uneasy', look: 'white hood, bare feet', items: ['Dream journal', 'Lantern staff', 'Dried lavender'],
        social: { reputation: 'Beloved', influence: 'Modest', notoriety: 'None' },
    },
    {
        name: 'Noct', title: 'Gunslinger With a Plan', race: 'Human', age: '27', affiliation: 'Wanted in two towns',
        bars: bars(['Health', 90], ['Energy', 80], ['Resolve', 85], ['Focus', 97], ['Luck', 7, 13]),
        attributes: attributes(60, 89, 57, 94, 85, 79),
        skills: skills(['Pistols', 9], ['Cards', 8], ['Bluffing', 7], ['Locks', 5]),
        abilities: abilities(['Pinning Shot', 'Nails a sleeve or a cape to the nearest wall.', '10 Focus'], ['Third Step', 'Something he set up earlier turns out to matter now.', '3 Luck']),
        body: 'Good', rest: 'Rested', mood: 'amused', look: 'long blue coat', items: ['Two pistols', 'Marked cards', 'Someone else\'s watch'],
        social: { reputation: 'Doubtful', influence: 'Small', notoriety: 'Wanted' },
    },
    {
        name: 'Ash', title: 'Knight Without a Crest', race: 'Half-Fae', age: '29', affiliation: 'Formerly the Royal Guard',
        bars: bars(['Health', 95], ['Energy', 70], ['Resolve', 60], ['Guard', 88], ['Frost', 46, 80]),
        attributes: attributes(92, 55, 90, 68, 64, 71),
        skills: skills(['Shield', 9], ['Spear', 7], ['Court Manners', 6], ['Riding', 5], ['Frostcraft', 5]),
        abilities: abilities(['Frost Lance', 'Shapes the cold in the air into a spear.', '14 Frost'], ['Hold the Line', 'Nobody behind the shield can be moved.', '20 Guard']),
        body: 'Sturdy', rest: 'Tired', mood: 'tense', look: 'armour with the crest scratched off', effects: ['Old oath'], items: ['Tower shield', 'A key without a door'],
        social: { reputation: 'Deserter', influence: 'Lost', notoriety: 'Whispered about' },
    },
    {
        name: 'The King', here: false, title: 'Keeper of the Dark Crown', race: 'Unknown', age: 'Older than the palace', affiliation: 'The Crimson Throne',
        bars: bars(['Health', 100], ['Energy', 100], ['Resolve', 100], ['Majesty', 840, 840]),
        attributes: attributes(88, 52, 97, 86, 93, 99),
        skills: skills(['Command', 10], ['Card Magic', 9], ['Greatsword', 8], ['Patience', 3], ['Apologies', 1]),
        abilities: abilities(['Crown of Ruin', 'The crown falls on someone, and everything around them follows.', '300 Majesty'], ['House of Spades', 'Every card in the hall turns into a blade.', '150 Majesty'], ['Kneel', 'A word that makes knees forget how to stand.', '60 Majesty']),
        body: 'Untouched', rest: 'Sleepless', mood: 'bored', look: 'a crown too large for his head', items: ['The Dark Crown', 'A deck with one card missing', 'A royal guard\'s sword'],
        social: { reputation: 'Feared', influence: 'Absolute', notoriety: 'Legendary' },
    },
];

// People the party met on the way, for the codex.
export const ENCOUNTERS = [
    {
        scene: { place: 'Hollow Road', date: 'Three days earlier', time: 'Dusk' },
        people: [{ name: 'Captain Orla Vane', here: true, title: 'Toll Captain', race: 'Human', affiliation: 'The Road Wardens', look: 'rusted breastplate, orange sash', event: 'Lost a duel over three copper coins and ran into the woods.', bonds: [{ to: 'SirIdle', value: -30, label: 'humiliated' }, { to: 'Noct', value: -24, label: 'robbed' }] }],
        codex: [{ name: 'Captain Orla Vane', end: 'escaped', facts: [{ topic: 'weakness', about: 'She drops her guard to the left after every heavy swing.', by: 'seen' }, { topic: 'goal', about: 'She wants the toll road back under her own flag.', by: 'told' }], rumours: ['The Road Wardens threw her out last winter.'], views: [{ to: 'SirIdle', about: 'Next time I bring more people, and you bring that same smug face.' }] }],
    },
    {
        scene: { place: 'The Crossroads Inn', date: 'Two days earlier', time: 'Night' },
        people: [{ name: 'Berta', here: true, title: 'Innkeeper', race: 'Human', age: '61', affiliation: 'The Crossroads Inn', look: 'flour-dusted apron', event: 'Gave four strangers her last warm room.', bonds: [{ to: 'SirIdle', value: 27, label: 'motherly' }, { to: 'Mira', value: 30, label: 'fond' }] }],
        codex: [{ name: 'Berta', secret: 'She cooked for the palace until the night the old queen died.', facts: [{ topic: 'likes', about: 'She collects spoons from every guest who cannot pay.', by: 'told' }, { topic: 'fears', about: 'She will not say the King\'s name after dark.', by: 'seen' }], rumours: ['Nobody has seen her leave the inn in ten years.', 'She waters the ale.'], views: [{ to: 'SirIdle', about: 'Too thin, too quiet, and he washed his own plate. I like that one.' }] }],
    },
];

// What happened before the first message, one event at a time, so the chronicle starts with a past.
const before = (place, date, time, events) => ({ scene: { place, date, time }, people: Object.entries(events).map(([name, event]) => ({ name, event })) });
const [first, ...later] = [
    before('Hollow Road', 'Three days earlier', 'Dusk', { SirIdle: 'Found an unsigned invitation pinned under his borrowed blade.', Mira: 'Dreamed of a hall where the candles light themselves.', Noct: 'Won a palace map at cards, and did not cheat for once.', Ash: 'Recognised the handwriting, and told nobody.' }),
    before('The Crossroads Inn', 'Two days earlier', 'Night', { SirIdle: 'Agreed to travel with three strangers who held the same letter.', Mira: 'Healed Noct\'s hand after a disagreement about a watch.', Noct: 'Left the inn through a window, as planned.', Ash: 'Stood watch until morning without being asked.' }),
];
// What the world remembers of it, for the World screen.
const ON_THE_ROAD = {
    fame: [{ with: 'The Road Wardens', kind: 'group', who: 'SirIdle', change: -28, why: 'He beat their captain over three copper coins.' }, { with: 'The Road Wardens', kind: 'group', who: 'Noct', change: -24, why: 'He robbed their captain while she was losing a duel.' }],
    wanted: { coin: 'crowns', crimes: [{ who: 'Noct', what: 'Robbery of a toll captain', weight: 2 }] },
    doom: { name: 'The Last Card', about: 'When the King plays the last card of his deck, the crown takes him for good, and winter never ends.' },
    ruins: [{ place: 'The Hollow Road toll house', what: 'The gate lies in the ditch, and the roof burned through.', who: 'all', feeling: 'Merchants cheer when they pass. The Wardens spit.' }],
    choices: { made: { who: 'SirIdle', did: 'Let Captain Orla run into the woods', instead: ['Hand her to the guards at the crossroads', 'Take her along as a guide'] } },
    awake: { who: 'SirIdle', what: 'With three blades at his throat, he stopped being afraid of his own strength.', size: 1 },
    scars: [{ who: 'Noct', mark: 'Scarred hands', why: 'He caught the captain\'s blade so it would not reach Mira.' }],
    strain: [{ who: 'Ash', change: 28, why: 'The letter is in the handwriting of someone Ash buried.' }],
    trust: [{ a: 'SirIdle', b: 'Noct', change: -18, why: 'Noct robbed the captain in the middle of the duel.' }],
};
const AT_THE_INN = {
    fame: [{ with: 'The Crossroads Inn', kind: 'place', who: 'all', change: 22, why: 'They paid, washed up and mended the door.' }, { with: 'Berta', kind: 'person', who: 'Mira', change: 26, why: 'Mira healed her bad knee.' }],
    lies: { told: [{ who: 'Noct', to: 'Berta', lie: 'We are actors on the way to a wedding.', truth: 'They are on the way to the King.' }] },
    lives: [{ name: 'The King', did: 'He dismissed his last servants and set the table for four himself.' }],
    choices: { made: { who: 'all', did: 'Travelled on together with the same letter', instead: ['Burn the letters and go home'] } },
    corruption: { offer: { who: 'SirIdle', name: 'The Winter Crown', from: 'the King\'s shadow', price: 'It asks only for the warmth in his hands.' } },
    keepsakes: { got: [{ who: 'Mira', item: 'Blue ribbon', memory: 'Berta\'s daughter tied it around her wrist for luck.' }, { who: 'Noct', item: 'A stopped watch', memory: 'It stopped the night his brother left.' }] },
    strain: [{ who: 'Ash', change: 30, why: 'The King knew the name Ash gave up.' }, { who: 'Mira', change: 12, why: 'She could not heal everyone at the inn.' }],
    trust: [{ a: 'Mira', b: 'Noct', change: 16, why: 'She healed his hand, and he stayed to say thank you.' }],
};
// Moves are counted by the fights, never by the AI, so these go straight into the stats.
export const PRACTISED = [
    { who: 'SirIdle', name: 'Winter Moon Cleave', note: 'A crescent of cold light that leaves frost where it lands.', from: 'Moon Cleave', uses: 11, stage: 1, slot: 'skill', kind: 'attack', power: 'heavy', target: 'enemies', effect: 'slash', basic: 'slash', status: '' },
    { who: 'Noct', name: 'Quick Stab', note: 'Over before anyone sees the knife.', from: '', uses: 5, stage: 0, slot: 'attack', kind: 'attack', power: 'light', target: 'enemy', effect: 'slash', basic: 'slash', status: '' },
];
export const PROLOGUE = [
    { ...first, ...ON_THE_ROAD, people: RECORDS.map(record => ({ ...record, event: first.people.find(person => person.name === record.name)?.event })) },
    ...later.map(stats => ({ ...stats, ...AT_THE_INN, people: [...stats.people, { name: 'The King', here: false }] })),
];
