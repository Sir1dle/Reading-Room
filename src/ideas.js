// The extra ideas a host can switch on. An idea that is off changes nothing and adds nothing to what the AI gets.
import { getSettings, saveSettings } from './settings.js';

export const GROUPS = ['Fights', 'Your character', 'The world', 'With friends', 'Tools'];

// "options" holds the settings of an idea that has some: [id, name, about]. "needs" is an idea it cannot work without, so both go on together.
export const IDEAS = [
    {
        id: 'difficulty', group: 'Fights', name: 'Difficulty',
        about: 'The further an enemy is above you, the harder they hit and the faster they attack. 50 levels above you, your attacks and words do nothing and one hit ends you.',
        options: [
            ['normal', 'Normal', 'Fair near your level, but mistakes hurt.'],
            ['hard', 'Hard', 'Harder hits and faster, thicker attacks. The fallen only get up when someone heals them.'],
            ['extreme', 'Extreme', 'Near-perfect dodging and teamwork, or you lose.'],
            ['adaptive', 'Adaptive', 'Moves between Normal, Hard and Extreme. An easy win makes the next fight harder, a loss makes it easier.'],
        ],
    },
    {
        id: 'defeat', group: 'Fights', name: 'Losing isn\'t the end',
        about: 'A lost fight does not kill the party. You are captured, robbed or scarred instead, it stays in your stats, and the story goes on from there.',
    },
    {
        id: 'limiter', group: 'Fights', name: 'Power limiter',
        about: 'Strong characters hold back at first and hit softer. You are told when they stop, which happens once you hurt them enough or the fight drags on.',
    },
    {
        id: 'learning', group: 'Fights', name: 'Enemy learns you',
        about: 'Use the same attack too often and the enemy sees it coming, so it hurts less. Smart enemies learn faster, beasts never do, and someone far below you cannot stop it anyway.',
    },
    {
        id: 'friendly', group: 'Fights', name: 'Friendly fire',
        about: 'A badly timed heavy or team attack can hit a friend. In turn-based fights this can happen with heavy attacks that sweep over all enemies. A friend never falls to it.',
    },
    {
        id: 'weapon', group: 'Fights', name: 'Weapon break',
        about: 'Defending against heavy hits from someone very strong wears down your weapon until it shatters, and your attacks are weaker for the rest of the fight. Tough weapons last longer and unbreakable ones never break.',
    },
    {
        id: 'limbs', group: 'Fights', name: 'Broken limbs',
        about: 'Hits land on a part of the body. A broken arm weakens attacks, a broken leg makes dodging harder, and healing mends them. It works on enemies too, and the story remembers what was still broken after the fight.',
    },
    {
        id: 'limit', group: 'Fights', name: 'Limit break',
        about: 'Nearly dying gives you one desperate ultimate move. You get it once per fight and can use it once.',
    },
    {
        id: 'bluff', group: 'Fights', name: 'Bluff',
        about: 'Everyone gets a move to talk big, which can make an enemy lose their turn. It works less each time, and smart enemies see through it and hit harder.',
    },
    {
        id: 'style', group: 'Fights', name: 'Style rank',
        about: 'Every fight is graded from D to SSS for not getting hit, timing, variety and teamwork. A better grade gives more XP while leveling is on, and people in the story notice how you fought.',
    },
    {
        id: 'clash', group: 'Fights', name: 'Clash',
        about: 'When your heavy attack meets an enemy\'s heavy attack, everyone mashes a button to win the struggle. Win and theirs is blown away, lose and you get hurt.',
    },
    {
        id: 'words', group: 'Fights', name: 'Final words',
        about: 'When a boss falls, time slows down and whoever beat them chooses what to say. The story remembers it.',
    },
    {
        id: 'mercy', group: 'Fights', name: 'Mercy moment',
        about: 'When a strong enemy falls, the party gets 10 seconds to spare or finish them. It only happens when it fits who they are, and without an answer they live.',
    },
    {
        id: 'laststand', group: 'Fights', name: 'Last stand',
        about: 'When a fight goes badly, a fallen player can get up once more and hold the enemy off alone, so the others escape. It costs a wound that never heals and lowers their health in every later fight. The wound is only remembered while the stats are on.',
    },
    {
        id: 'stealth', group: 'Fights', name: 'Stealth openings',
        about: 'When the enemies have not noticed you yet, you can try to sneak up on them. Do it well and the first round is free. Get caught and it is theirs. Some enemies always know you are there.',
    },
    {
        id: 'phases', group: 'Fights', name: 'Boss phases',
        about: 'At half health a boss changes form, with new attacks, another arena and other music. Only bosses who really have such a form, or whose story leads there.',
    },
    {
        id: 'chase', group: 'Fights', name: 'Chases',
        about: 'Everyone gets a move to run from a fight. The party then has a few seconds for each obstacle on the way out. Choose well and you get away, choose badly and they catch up with you.',
    },
    {
        id: 'duel', group: 'Fights', name: 'Betrayal duels',
        about: 'When the story turns ugly, players can fight each other. Challenge a friend, and if they accept you duel turn by turn while the others watch. Nobody dies, you can yield, and the story remembers who won.',
    },
    {
        id: 'tiers', group: 'Your character', name: 'Stat roll',
        about: 'Everyone rolls the dice for each character card, from F- up to SS+, and very rarely Z. You get 3 spins for each card and the last one counts. Spins you have left can still be used during the story. Another card means new spins, and going back to a card brings back what you had. The roll changes how hard you hit, how much you can take, how well you heal and who listens to you.',
    },
    {
        id: 'titles', group: 'Your character', name: 'Titles',
        about: 'Do something people will talk about and they give you a name for it, good or bad. It shows on your card, and characters who heard of it react. Needs the stats to be on.',
    },
    {
        id: 'awakenings', group: 'Your character', name: 'Awakenings', needs: 'tiers',
        about: 'A huge moment in the story can raise your tier by a whole letter, such as D to C, and once in a while by two. It is rare, and it lasts for this story. Works together with Stat roll, so that goes on too. Needs the stats to be on.',
    },
    {
        id: 'scars', group: 'Your character', name: 'Scars',
        about: 'A defeat leaves a mark that never fades. Each scar has a small downside and a small perk in fights. Needs the stats to be on.',
    },
    {
        id: 'corruption', group: 'Your character', name: 'Corruption',
        about: 'Something forbidden may offer you power, and you decide whether to take it. It makes you stronger in fights, but it grows, and the AI slowly gets a say in what you do. Needs the stats to be on.',
    },
    {
        id: 'oaths', group: 'Your character', name: 'Oaths',
        about: 'Swear a vow under World. The harder it is to keep, the harder you hit while you keep it. Break it and you are weaker for a long time. Needs the stats to be on.',
    },
    {
        id: 'keepsakes', group: 'Your character', name: 'Keepsakes',
        about: 'Small things you carry because of a memory. One can take a deadly blow for you once, and then it is gone. Needs the stats to be on.',
    },
    {
        id: 'breaking', group: 'Your character', name: 'Breaking point',
        about: 'Too much loss and you snap. For a few replies you are stronger, but not in control, and in fights you may hit your friends. Comfort keeps it away. Needs the stats to be on.',
    },
    {
        id: 'lastwords', group: 'Your character', name: 'Last words',
        about: 'When a character falls for good, their player\'s screen goes dark and quiet and they type the final line. That player also decides whether this really is the end. Needs the stats to be on.',
    },
    {
        id: 'lastwill', group: 'Your character', name: 'Last will',
        about: 'Everyone can write a letter under World that the others only get to read if that character dies. The letters are kept in the host\'s chat file. Needs the stats to be on.',
    },
    {
        id: 'phobias', group: 'Your character', name: 'Phobias',
        about: 'Everyone answers in secret whether their character has a phobia, or spins for a random one that stays covered until they look. When it shows up, that player\'s screen shakes and they are weaker for a while. Only they are told why. Needs the stats to be on.',
    },
    {
        id: 'signature', group: 'Your character', name: 'Signature move',
        about: 'Use the same move often enough in fights and it evolves, with a new name, a new animation and more power. Each player gets one, and it can evolve once more later. Needs the stats to be on.',
    },
    {
        id: 'secrets', group: 'The world', name: 'Secrets',
        about: 'The story hides things for you to find. Uncover one and everyone gets an achievement. Needs the stats to be on.',
    },
    {
        id: 'codex', group: 'The world', name: 'Codex',
        about: 'A book of everyone you come across. It starts with the basics and fills up as you bond with them or find things out. A weak point you learned helps in fights, and knowing what someone cares about makes your words count for more. Needs the stats to be on.',
    },
    {
        id: 'reputation', group: 'The world', name: 'Reputation',
        about: 'Each town, group and person remembers you differently, as a hero in one place and a monster in another, and treats you that way. Needs the stats to be on.',
    },
    {
        id: 'wanted', group: 'The world', name: 'Wanted posters',
        about: 'Crimes that someone saw put a price on your head and a poster with your picture on the wall. The higher it gets, the worse the people who come looking for you. Needs the stats to be on.',
    },
    {
        id: 'trials', group: 'The world', name: 'Trials', needs: 'wanted',
        about: 'When the law catches someone who is wanted, they stand trial and their friends speak for them as lawyers and witnesses. The court only believes what really happened, and a prosecutor picks every argument apart. Win over the jury in five rounds or the sentence stands. Works together with Wanted posters, so that goes on too.',
    },
    {
        id: 'doom', group: 'The world', name: 'Doom clock',
        about: 'Something terrible is coming, and everyone can see how close it is. It comes nearer by itself and faster with bad choices, and you can hold it back. At midnight it really happens. Needs the stats to be on.',
    },
    {
        id: 'lies', group: 'The world', name: 'Lies spread',
        about: 'A lie you tell someone travels from person to person, until somebody who knows better confronts you with it. Needs the stats to be on.',
    },
    {
        id: 'ruins', group: 'The world', name: 'Ruins of your past',
        about: 'Places you wrecked stay wrecked until someone rebuilds them, and the people there remember who did it. Needs the stats to be on.',
    },
    {
        id: 'lives', group: 'The world', name: 'Living characters',
        about: 'People carry on with their lives while you are away, so you find them changed when you meet again. Needs the stats to be on.',
    },
    {
        id: 'butterfly', group: 'The world', name: 'Butterfly effect',
        about: 'A map of your choices, the paths you did not take and what came of it all. The story lets old choices come back. With Group decisions on, your votes are on it too. Needs the stats to be on.',
    },
    {
        id: 'news', group: 'The world', name: 'World news',
        about: 'When a session ends, the world prints a newspaper about it, with rumours about your party. Some of them are wrong, and people believe them next time. The host ends a session with the leave button. Old papers are under World.',
    },
    {
        id: 'paths', group: 'With friends', name: 'Group decisions',
        about: 'When something serious is at stake, everyone votes on what the group does, and the AI follows the choice. Each player can hide the vote. Needs the stats to be on.',
    },
    {
        id: 'votes', group: 'With friends', name: 'Voting on edits, swipes and deletes',
        about: 'Everyone can ask to change a message, and most of the group has to agree. Changing what a player wrote is up to that player.',
    },
    {
        id: 'trust', group: 'With friends', name: 'Trust meter',
        about: 'How far each two of you can rely on each other. Betrayals lower it and saving each other raises it. It makes team attacks and healing each other stronger or weaker. Needs the stats to be on.',
    },
    {
        id: 'whispers', group: 'With friends', name: 'Private whispers',
        about: 'Two players can scheme without the others seeing it, not even the host. The AI knows what was whispered so that a plan can work, and it is told to never give it away.',
    },
    {
        id: 'flashbacks', group: 'With friends', name: 'Flashbacks',
        about: 'Two players act out a scene from their shared past while the others watch. Once both agree on it, it really happened, and the AI treats it that way.',
    },
    {
        id: 'arrival', group: 'With friends', name: 'Late arrival',
        about: 'A friend who joins a story that is already running gets a proper entrance with the next reply. They can say how they arrive or leave it to the AI.',
    },
    {
        id: 'skip', group: 'With friends', name: 'Time skip',
        about: 'Anyone can ask to jump ahead. Everyone writes how many days, months, years or eons should pass, the group votes on it, and then each player tells what they did in between. The AI goes on from there.',
    },
    {
        id: 'split', group: 'With friends', name: 'Split party',
        about: 'The party splits into two groups in different places at once. Each group plays its own scene on its own screen and only knows who is with the others and where. Once everyone is back, both scenes become part of the story and you compare what happened. The AI writes for each group in turn, with instructions of its own instead of your preset.',
    },
    {
        id: 'games', group: 'With friends', name: 'Side games',
        about: 'Chess, would you rather, truth or dare and spin the bottle, for whoever is out of the story right now. The others go on without them. Nothing from the games reaches the AI.',
    },
    {
        id: 'awards', group: 'With friends', name: 'Party awards',
        about: 'When a session ends, the AI looks through the story and the fight logs and picks the MVP, the biggest liar and the worst decision. Needs at least two players.',
    },
    {
        id: 'episode', group: 'With friends', name: 'Episode ending',
        about: 'A session closes like an episode, with a title, the best things someone really said and a teaser for next time. The story picks the teaser up again.',
    },
    {
        id: 'diary', group: 'With friends', name: 'Shared diary',
        about: 'When a session ends, everyone writes one line about it. Together they become a book you can read again under World.',
    },
    {
        id: 'quotes', group: 'With friends', name: 'Quote wall',
        about: 'Everyone can pin the funniest or best lines with the pin on a message, and read them together under World. The wall stays with the chat. Whoever pinned a line can take it down, and so can the host. Nothing of it goes to the AI.',
    },
    {
        id: 'summary', group: 'Tools', name: 'Summary',
        about: 'The AI sums up older messages, so the story does not forget them in a long chat. A long chat takes several AI requests to catch up. The host can read and correct it under Options, Story. Its own API key, base URL and model are under Setup.',
    },
    {
        id: 'ownvoice', group: 'Tools', name: 'Don\'t speak for me',
        about: 'A strict rule goes out last with every reply, also when you play alone: the AI may not write what a player says, does, thinks, feels or decides. It stops and waits when it is a player\'s turn to act.',
    },
    {
        id: 'repeats', group: 'Tools', name: 'No repeats',
        about: 'Finds phrases the AI keeps using in its latest replies, like "a breath they didn\'t know they were holding", and tells it to stop. It needs no extra AI request. The host can read the current list under Options.',
    },
    {
        id: 'thinking', group: 'Tools', name: 'Keep thinking hidden',
        about: 'For every AI model, old or new: it has to think inside the thinking tag, and only the roleplay reply is shown. Anything else it writes moves into the thinking block of the message in your app. Friends never see it.',
    },
];

const find = id => IDEAS.find(idea => idea.id === id);
export const isOn = id => getSettings().ideas.on.includes(id);

export function setIdea(id, on) {
    const { ideas } = getSettings();
    const { needs } = find(id) ?? {};
    // Without what it needs, an idea goes off as well.
    const gone = on ? [id] : [id, ...IDEAS.filter(idea => idea.needs === id).map(idea => idea.id)];
    ideas.on = ideas.on.filter(item => !gone.includes(item));
    if (on) ideas.on.push(id);
    if (on && needs && !ideas.on.includes(needs)) ideas.on.push(needs);
    saveSettings();
}

export function getOption(id) {
    const { options } = find(id);
    const chosen = getSettings().ideas.options[id];
    return options.some(([option]) => option === chosen) ? chosen : options[0][0];
}

export function setOption(id, option) {
    getSettings().ideas.options[id] = option;
    saveSettings();
}

// The fixed difficulties, from easiest to hardest. "Adaptive" is always at one of them, see combat/adaptive.js.
export const STEPS = find('difficulty').options.filter(([id]) => id !== 'adaptive');
export const isAdaptive = () => isOn('difficulty') && getOption('difficulty') === 'adaptive';
export const getAdaptive = () => (STEPS.find(([id]) => id === getSettings().adaptive) ?? STEPS[0])[0];

export function setAdaptive(step) {
    getSettings().adaptive = step;
    saveSettings();
}

// Empty while difficulty is off.
export const getDifficulty = () => (isAdaptive() ? getAdaptive() : isOn('difficulty') ? getOption('difficulty') : '');

// What friends are told about the ideas that are on.
export const packIdeas = () => IDEAS.filter(({ id }) => isOn(id)).map(({ id, options }) => ({ id, option: options ? getOption(id) : '' }));

// Runs at a friend. Only ideas this version knows are shown, in its own words.
export function readIdeas(raw) {
    const given = Array.isArray(raw) ? raw : [];
    return IDEAS.flatMap(({ id, name, about, options = [] }) => {
        const sent = given.find(item => item?.id === id);
        if (!sent) return [];
        const option = options.find(([key]) => key === sent.option);
        return [{ id, name: option ? `${name}: ${option[1]}` : name, about: option ? `${about} ${option[2]}` : about }];
    });
}
