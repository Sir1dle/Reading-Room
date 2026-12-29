// A pretend chat with pretend friends, so the roleplay screen can be tried without an AI.
import { sampleFight as classicFight } from '../combat/classic/samples.js';
import { sampleTalk } from '../combat/sample-talk.js';
import { KING, SAMPLE_PLAYERS, showSamplePeople } from '../combat/sample-people.js';
import { sampleFight } from '../combat/samples.js';
import { playSampleGames } from '../games/sample-games.js';
import { setLine } from '../wiki.js';
import { writePages } from './codex.js';
import { ENCOUNTERS, PRACTISED, PROLOGUE } from './sample-records.js';
import { readTracker } from './tracker.js';
import { openStory } from './ui.js';

const YOU = 'siridle';
const NARRATOR = 'The King';
const FRIEND_MS = 1500;
const WORD_MS = 28;
const STATS_MS = 1400;

const ABOUT = {
    siridle: 'A quiet swordsman who carries a borrowed blade.',
    mira: 'A healer who dreams of places before she sees them.',
    noct: 'A gunslinger who plans three steps ahead and jokes about the fourth.',
    ash: 'A wandering knight who left the royal guard.',
};
const PLAYERS = SAMPLE_PLAYERS.map(player => ({ ...player, host: player.id === YOU, description: ABOUT[player.id] }));

const bars = (...values) => ['Health', 'Energy', 'Resolve'].map((name, index) => ({ name, value: values[index] }));
const bonds = (...rows) => rows.map(([to, value, label]) => ({ to, value, label }));

// Each beat is one reply of the pretend AI: its possible texts, and the stats that follow from it.
const BEATS = [
    {
        texts: ['The palace gates close behind you with a sound like a held breath. Candles light themselves, one after another, all the way to the throne.\n\n"Four of you," says the King. He does not look up from his cards. "I was told three. *How delightful.* Someone lied to me."'],
        stats: {
            scene: { place: 'The Throne Room', date: 'Last night of autumn', time: 'Midnight', weather: 'Rain on the windows', state: 'Uneasy welcome' },
            people: [
                { name: 'SirIdle', bars: bars(100, 90, 80), mood: 'watchful', doing: 'standing in front of the others', event: 'Walked into the throne room first.', look: 'rain-soaked grey coat', items: ['Borrowed blade', 'Healing Potion'] },
                { name: 'Mira', bars: bars(85, 95, 70), mood: 'uneasy', doing: 'counting the candles', event: 'Recognised the hall from her dream.', look: 'white hood, bare feet', items: ['Dream journal'] },
                { name: 'Noct', bars: bars(90, 80, 85), mood: 'amused', doing: 'watching the exits', event: 'Counted the ways out, and found one fewer than on the map.', look: 'long blue coat', items: ['Two pistols', 'Marked cards'] },
                { name: 'Ash', bars: bars(95, 70, 60), mood: 'tense', doing: 'avoiding the King\'s eyes', event: 'Came back to the palace for the first time in six years.', look: 'armour with the crest scratched off', effects: ['Old oath'], items: ['Tower shield'] },
                { name: 'The King', bars: bars(100, 100, 100), mood: 'entertained', doing: 'playing cards alone', event: 'Received four guests, although he was told three.', here: true, look: 'a crown too large for his head', items: ['The Dark Crown'], thought: 'The knight came back. I kept their room exactly as it was.', bonds: bonds(['SirIdle', 0, 'curious'], ['Mira', 10, 'intrigued'], ['Noct', -10, 'suspicious'], ['Ash', -25, 'betrayed']) },
            ],
            goals: ['Find out why the King sent the invitation', 'Get Ash\'s sword back'],
            doom: { move: 1, why: 'Four guests came where three were expected.' },
            fame: [{ with: 'The King', kind: 'person', who: 'Ash', change: -25, why: 'Ash left without a word, six years ago.' }],
            codex: [{ name: 'The King', secret: 'He sent the invitations because he did not know how else to ask Ash to come home.', rumours: ['The crown eats whoever wears it.', 'He has not slept since the old queen died.'], views: [{ to: 'SirIdle', about: 'A borrowed blade and a borrowed name. How interesting.' }] }],
        },
    },
    {
        texts: [
            'The King lays down one card. It is a portrait of Ash, much younger, in polished armour.\n\n"You left without saying goodbye," he says, and the candles nearest to the knight go out. Cold rolls over the floor and climbs up everyone\'s boots.\n\nHe finally looks up. "Tell me why you brought them here. *Slowly.* I have all night, and you have until the next card."',
            'For a moment nobody moves. Then the King laughs, one short bark that shakes dust from the ceiling.\n\n"Good. You still talk back." He flicks a card across the hall. It buries itself in the pillar beside Ash\'s head, and frost spreads out from it.\n\n"That was the polite one."',
        ],
        stats: {
            scene: { place: 'The Throne Room', time: 'Past midnight', weather: 'Rain turning to sleet', state: 'Old wounds open' },
            people: [
                { name: 'SirIdle', bars: bars(100, 84, 84), mood: 'steady', doing: 'keeping a hand near the blade', event: 'Kept his nerve when the candles went out.', attributes: [{ name: 'Presence', value: 75 }] },
                { name: 'Mira', bars: bars(80, 90, 64), mood: 'worried', doing: 'warming her hands on a candle', event: 'Was touched by the cold that follows the King.', body: 'Shivering', effects: ['Chilled'] },
                { name: 'Noct', bars: bars(90, 78, 85), mood: 'calculating', doing: 'counting the King\'s cards', event: 'Noticed that the deck is one card short.', skills: [{ name: 'Cards', level: 9 }] },
                { name: 'Ash', bars: bars(88, 62, 45), mood: 'ashamed', doing: 'staring at the portrait', event: 'Saw the portrait the King had kept.', effects: ['Old oath', 'Chilled'] },
                { name: 'The King', bars: bars(100, 96, 92), mood: 'wounded pride', doing: 'shuffling without looking', event: 'Asked Ash for the reason, after six years of not asking.', thought: 'Say you are sorry. I would forgive all of it.', bonds: bonds(['SirIdle', 6, 'respect'], ['Mira', 14, 'intrigued'], ['Noct', -16, 'suspicious'], ['Ash', -32, 'hurt']) },
            ],
            goals: ['Find out why the King sent the invitation', 'Get Ash\'s sword back', 'Learn what the cards do'],
            doom: { move: 1, why: 'The King played another card.' },
            lies: { heard: [{ n: 1, by: 'The King' }] },
            codex: [{ name: 'The King', facts: [{ topic: 'ties', about: 'Ash served him, and he kept their portrait for six years.', by: 'seen' }, { topic: 'weakness', about: 'His deck is one card short, and he loses his rhythm when it runs out.', by: 'found' }] }],
        },
    },
    {
        texts: [
            'The last card falls. The King stands, and the throne slides back as if it were afraid of him.\n\n"Enough talking." His shadow climbs the wall behind him and keeps climbing. "If you want the sword, *earn it.*"\n\nThe doors slam shut. Every card on the table turns over at once, and all of them are spades.',
            '"I hoped you would say anything else," the King says quietly.\n\nHe closes his fist, and the cards rise around him like a flock of birds. The windows burst inward. Somewhere under the noise, he sounds almost sad.\n\n"On your guard, then."',
        ],
        stats: {
            scene: { place: 'The Throne Room', time: 'The darkest hour', weather: 'Storm breaking through the windows', state: 'Crisis' },
            people: [
                { name: 'SirIdle', bars: bars(96, 80, 90), mood: 'determined', doing: 'drawing the blade', event: 'Drew the borrowed blade against a king.' },
                { name: 'Mira', bars: bars(76, 86, 72), mood: 'brave', doing: 'stepping up beside Ash', event: 'Refused to let Ash stand alone.', effects: ['Chilled'] },
                { name: 'Noct', bars: bars(90, 74, 88), mood: 'focused', doing: 'aiming at the crown', event: 'Took aim at the most expensive hat in the country.' },
                { name: 'Ash', bars: bars(88, 58, 62), mood: 'resolved', doing: 'raising the shield', event: 'Raised the shield against the man who gave it.', effects: ['Old oath'] },
                { name: 'The King', mood: 'furious', doing: 'calling the cards to him', event: 'Challenged his guests for the sword.', bars: [...bars(100, 90, 85), { name: 'Majesty', value: 610 }], thought: 'Do not make me win.', bonds: bonds(['SirIdle', 2, 'rival'], ['Mira', 10, 'reluctant'], ['Noct', -24, 'hostile'], ['Ash', -40, 'heartbroken']) },
            ],
            goals: ['Survive the King', 'Get Ash\'s sword back'],
            fight: true,
            doom: { move: 2, why: 'Every card turned over at once.' },
            wanted: { crimes: [{ who: 'SirIdle', what: 'Drawing a blade on the King', weight: 4 }, { who: 'Noct', what: 'Aiming at the crown', weight: 3 }] },
            ruins: [{ place: 'The Throne Room', what: 'Every window is gone, and frost has split the pillars.', who: 'all', feeling: 'Nobody but the King was there to see it.' }],
            codex: [{ name: 'The King', facts: [{ topic: 'power', about: 'Every card in the hall answers to him as a blade.', by: 'seen' }] }],
        },
    },
    {
        texts: [
            'Silence comes back slowly. Cards drift down through the broken window light and melt before they touch the floor.\n\nThe King sits on the lowest step of his own throne with the crown in his lap. He looks smaller without it. "It is behind the tapestry," he says. "The sword. I had it polished every week."\n\nHe does not look at Ash when he says it.',
            'The storm moves off, and what is left is only rain. The King turns the crown over in his hands.\n\n"I invited you," he says to Ash, "because I did not know how else to ask you to visit."\n\nBehind him, a tapestry sways. Steel glints underneath.',
        ],
        stats: {
            scene: { place: 'The Throne Room', time: 'Before dawn', weather: 'Soft rain', state: 'Fragile peace' },
            people: [
                { name: 'SirIdle', bars: bars(72, 48, 92), mood: 'relieved', doing: 'lowering the blade', event: 'Outlasted the King and spared him.', body: 'Battered', rest: 'Worn out', skills: [{ name: 'Blade', level: 9 }], social: { reputation: 'Kingbreaker' }, effects: ['Bruised ribs'] },
                { name: 'Mira', bars: bars(66, 40, 82), mood: 'gentle', doing: 'binding wounds', event: 'Bound the wounds of both sides.', rest: 'Exhausted' },
                { name: 'Noct', bars: bars(70, 52, 88), mood: 'thoughtful', doing: 'picking up a card', event: 'Found the missing card. It was a portrait.', items: ['Two pistols', 'Marked cards', 'The missing card'] },
                { name: 'Ash', bars: bars(58, 34, 80), mood: 'torn', doing: 'looking at the tapestry', event: 'Learned that the sword was polished every week.', body: 'Wounded', rest: 'Exhausted', effects: ['Cut arm'] },
                { name: 'The King', mood: 'tired', doing: 'holding the crown in his lap', event: 'Took off the crown.', body: 'Broken', bars: [...bars(24, 20, 40), { name: 'Majesty', value: 95 }], look: 'grey hair, no crown', thought: 'Stay for breakfast. Please.', bonds: bonds(['SirIdle', 12, 'respect'], ['Mira', 20, 'grateful'], ['Noct', -14, 'grudging'], ['Ash', -30, 'hopeful']) },
            ],
            goals: ['Get Ash\'s sword back', 'Decide what happens to the King'],
            doom: { move: -1, why: 'The King took off the crown.' },
            titles: [{ who: 'SirIdle', name: 'Kingbreaker', why: 'He brought a king to his knees and let him live.' }],
            fame: [{ with: 'The King', kind: 'person', who: 'all', change: 18, why: 'They could have ended him and did not.' }],
            lies: { ended: [{ n: 1, how: 'exposed' }] },
            choices: { made: { who: 'SirIdle', did: 'Spared the King', instead: ['Take the crown', 'Leave him to the storm'] }, results: [{ n: 2, what: 'Four came to the palace where the King was told three.' }] },
            codex: [{ name: 'The King', secretFound: true, settled: [{ n: 1, is: 'false' }], facts: [{ topic: 'likes', about: 'He had Ash\'s sword polished every week.', by: 'told' }], views: [{ to: 'SirIdle', about: 'You could have ended me and did not. Sit down. Eat something.' }] }],
        },
    },
];

const SESSION = {
    news: {
        paper: 'The Lantern Post', headline: 'Lights Burn All Night at the Silent Palace',
        story: 'Four strangers walked through the palace gates at midnight, and for the first time in six years every candle in the throne room was lit. The night watch heard thunder indoors and glass breaking. By dawn the storm had passed and nobody had been carried out. The palace gave no word on who the guests were, but a baker by the east gate swears that one of them wore the old colours of the royal guard.',
        rumours: ['They say the King lost his crown in a game of cards.', 'The one with the pistols cheated, and the King let him.', 'A knight went in without a sword. Nobody goes in there without a sword.'],
    },
    awards: {
        mvp: { who: 'Mira', why: 'Bound the wounds of both sides, the King included.' },
        liar: { who: 'Noct', why: 'Told a king his cards were lucky while holding the marked ones.' },
        worst: { who: 'SirIdle', why: 'Drew a borrowed blade on a man who controls the weather.' },
    },
    episode: {
        title: 'The Fourth Guest',
        quotes: [{ who: 'The King', text: 'I was told three. How delightful. Someone lied to me.' }, { who: 'Noct', text: 'Four is a better number for cards anyway.' }, { who: 'Ash', text: 'I left because you stopped listening.' }],
        next: 'Something behind the tapestry has been polished every week for six years. Who else knew it was there?',
    },
};

const LINES = {
    mira: ['*I take one careful step forward.* "We came because you wrote to us. Your hand was shaking when you did."', '*I put my hand on Ash\'s arm.* "Whatever this is, you do not have to answer it alone."', '"I will not leave you hurt," *I tell the King, and kneel down beside him.*'],
    noct: ['"Four is a better number for cards anyway." *I pull up a chair and sit down without asking.*', '*I tilt my head at the deck.* "You are holding back the ace. Why?"', '*I flip the fallen card over.* "Huh. You never had the ace."'],
    ash: ['*I say nothing, but my grip on the shield tightens.*', '"I left because you stopped listening." *My voice comes out steadier than I feel.*', '*I walk to the tapestry, and stop with my hand on it.* "Every week?"'],
};

const SKIPS = {
    mira: { amount: { count: 6, unit: 'months' }, told: 'I went back to the river and learned to sleep without dreaming. I only managed it twice.' },
    noct: { amount: { count: 3, unit: 'years' }, told: 'I won a tavern in a card game, and lost it again to a better liar.' },
    ash: { amount: { count: 6, unit: 'months' }, told: 'I stood guard at a bridge nobody crosses. It was the best work I ever had.' },
};

const MEMORIES = {
    mira: ['"You were bleeding on my doorstep," *I say, and hold the lamp higher.* "I had not even unpacked yet."', '*I tie the bandage twice.* "There. Now you owe me a story."'],
    noct: ['*I push the last coin over the table.* "Double or nothing. You look like someone who has nothing."', '"You let me win," *I say, and I do not like how much that bothers me.*'],
    ash: ['*I stand at the gate in armour that is still too big for me.* "Nobody passes at night. Those are the rules."', '*I step aside.* "I did not see you. You did not see me."'],
};

const WHISPERS = {
    mira: ['I dreamed of this hall. The third candle on the left is wrong.', 'I will keep Ash busy. Go when the rain gets louder.'],
    noct: ['Finally, someone with a plan. I take the left door.', 'If this goes wrong, I never knew you.'],
    ash: ['The King must not find out. I know a way behind the throne.', 'You have my word.'],
};

const APART = {
    mira: ['*I hold the candle closer to the wall.* "Someone scratched names in here. A lot of them."', '*I step over the wet stones and listen.* "Do you hear that? It is breathing."', '"We should tell the others," *I say, and do not move.*'],
    noct: ['*I try the lock with a hairpin.* "Give me a moment. Or two."', '*I pocket the small key before anyone asks.* "What key?"', '"I vote we leave before the owner comes home."'],
    ash: ['*I put my shield between us and the dark.* "Stay behind me."', '*I kneel by the footprints.* "Guard boots. I wore the same ones."', '"I know this door," *I say quietly.* "I used to stand in front of it."'],
};

// What the pretend AI writes for a group that is on its own.
const PLACES = [
    'The way there is longer than it looked, and colder. When the last light is gone, something ahead starts to glow, faint and green, like a lamp behind a curtain.\n\nA door stands open. *It was not open a moment ago.*',
    'Inside, dust lies over everything but one chair. A cup on the table still steams.\n\n"You are early," says a voice from the stairs. Nobody comes down. "Or the others are late. It makes no difference to me."',
    'The voice laughs, and the glow goes out. In the dark, something small and metal rolls across the floor and stops at your feet.\n\nWhen the light returns, the cup is empty and the chair is gone.',
];

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function toHTML(text) {
    const escape = document.createElement('span');
    escape.textContent = text;
    return escape.innerHTML.split('\n\n')
        .map(part => `<p>${part.replace(/"([^"]+)"/g, '<q>"$1"</q>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>')}</p>`)
        .join('');
}

// All that was written into the codex before the first message, as the pages of the opening.
function openingPages() {
    return ENCOUNTERS.flatMap(raw => writePages(readTracker(raw, { players: PLAYERS }), { players: PLAYERS }).codex ?? []);
}

function createSampleChat() {
    const listeners = new Set();
    const met = { ...PROLOGUE.reduce((before, stats) => readTracker(stats, { players: PLAYERS, before }), null), signature: PRACTISED };
    const opening = writePages(readTracker(BEATS[0].stats, { players: PLAYERS, before: met }), { before: met, players: PLAYERS });
    if (opening.codex) opening.codex = [...openingPages(), ...opening.codex];
    const messages = [{ id: 0, name: NARRATOR, beat: 0, swipe: 0, swipes: [{ text: BEATS[0].texts[0], tracker: opening }] }];
    let stopped = false;
    let sessions = null;
    let made = messages.length;
    const last = () => messages.at(-1);
    const isReply = message => message?.beat !== undefined;
    const changed = () => listeners.forEach(listener => listener());
    const kept = () => {
        let value = null;
        return { read: () => value, save(next) { value = next; } };
    };

    async function stream(text, onText) {
        stopped = false;
        await wait(700);
        let shown = '';
        for (const word of text.split(/(?<= )/)) {
            if (stopped) break;
            shown += word;
            onText(shown);
            await wait(WORD_MS);
        }
        return shown.trim();
    }
    const textOf = (beat, version) => BEATS[beat].texts[version % BEATS[beat].texts.length];

    return {
        format: toHTML,
        story: () => messages.map(message => `${message.name}: ${message.swipes[message.swipe].text}`).join('\n\n'),
        card: () => 'The King: a lonely ruler who plays cards against himself.',
        stop() { stopped = true; },
        setNotes() {},
        pages: {
            messages: () => messages.map((message, id) => ({ ref: message, id, name: message.name, text: message.swipes[message.swipe].text, hidden: false, saved: message.summary ?? null })),
            save(message, saved) { message.summary = saved; },
            async ask() {
                await wait(STATS_MS);
                return 'The four came to the palace at midnight, although the King had been told three. He showed Ash a portrait he had kept for six years, and the talk turned into a fight over Ash\'s sword. SirIdle spared him. The King took off his crown and admitted that he only wanted Ash to visit. The sword is behind the tapestry, and Ash has not decided whether to forgive him.';
            },
            isShared: () => false,
        },
        wills: kept(),
        whispers: kept(),
        past: kept(),
        quotes: kept(),
        apart: {
            ...kept(),
            world: async () => 'The King: a lonely ruler who plays cards against himself.',
            async ask(prompt) {
                await wait(STATS_MS);
                const told = PLACES.filter(place => prompt.includes(place)).length;
                return PLACES[told % PLACES.length];
            },
        },
        sessions: {
            read: () => sessions,
            save(value) { sessions = value; },
            async ask() {
                await wait(STATS_MS);
                return SESSION;
            },
        },
        async ask() {
            const { stats } = BEATS[last().beat];
            await wait(STATS_MS);
            return stats;
        },
        slot() {
            if (!isReply(last())) return null;
            const version = last().swipes[last().swipe];
            return { read: () => version.tracker ?? null, write(tracker) { version.tracker = tracker; } };
        },
        trackerBefore() {
            const earlier = isReply(last()) ? messages.slice(0, -1) : messages;
            const message = earlier.findLast(item => isReply(item) && item.swipes[item.swipe].tracker);
            return message ? message.swipes[message.swipe].tracker : null;
        },
        trackersBefore() {
            const earlier = isReply(last()) ? messages.slice(0, -1) : messages;
            return earlier.filter(isReply).map(item => item.swipes[item.swipe].tracker).filter(Boolean);
        },
        onChange(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        async reply(onText) {
            const told = messages.filter(isReply).length;
            // After the last beat the sample goes round again, without the opening.
            const beat = told < BEATS.length ? told : 1 + (told - 1) % (BEATS.length - 1);
            const text = await stream(textOf(beat, 0), onText);
            if (text) messages.push({ id: made++, name: NARRATOR, beat, swipe: 0, swipes: [{ text }] });
            return Boolean(text);
        },
        async another(onText) {
            const message = last();
            if (messages.length === 1) throw new Error('This opening comes from the card. Write something first, then the AI can reply.');
            const text = await stream(textOf(message.beat, message.swipes.length), onText);
            if (text) message.swipe = message.swipes.push({ text }) - 1;
            return Boolean(text);
        },
        async swipe(step) {
            const message = last();
            if (isReply(message) && message.swipes[message.swipe + step]) message.swipe += step;
        },
        async post(player, text) {
            messages.push({ id: made++, name: player.name, avatar: player.avatar, player: true, swipe: 0, swipes: [{ text }] });
            changed();
        },
        async edit(id, text) {
            const message = messages.find(item => item.id === id);
            if (message) message.swipes[message.swipe].text = text;
            changed();
        },
        async remove(id) {
            const index = messages.findIndex(message => message.id === id);
            if (index >= 0) messages.splice(index, 1);
            changed();
        },
        messages: () => messages.map(message => {
            const { text } = message.swipes[message.swipe];
            return { id: message.id, text, raw: text, name: message.name, avatar: message.avatar ?? KING.src, player: Boolean(message.player), swipe: message.swipe, swipes: message.swipes.length, html: () => toHTML(text) };
        }),
    };
}

// The pretend friends post and get ready once you have done your part.
function playFriends(story) {
    const friends = PLAYERS.filter(player => player.id !== YOU);
    const said = new Map();
    const { state } = story.turns;
    let timer = 0;

    // They answer a time skip one after the other. Returns whether there is one.
    function skipTime() {
        const skip = story.skipping();
        if (!skip) return false;
        const vote = story.votes().list.find(({ kind }) => kind === 'skip');
        const next = friends.find(({ id }) => !story.isOut(id) && !(skip.stage === 'amount' ? skip.amounts[id] : skip.stage === 'vote' ? vote?.votes[id] : skip.told.includes(id)));
        if (!next) return true;
        const { amount, told } = SKIPS[next.id];
        if (skip.stage === 'amount') story.skip(next.id, { do: 'amount', ...amount });
        if (skip.stage === 'vote') story.vote(next.id, 'skip', vote.n, vote.options[0].id);
        if (skip.stage === 'tell') story.skip(next.id, { do: 'tell', text: told });
        return true;
    }

    // Whoever was whispered to whispers back. Returns whether someone did.
    function whisperBack() {
        for (const { id } of friends) {
            const all = story.own(id).whispers ?? [];
            const newest = all.at(-1);
            if (!newest || newest.mine) continue;
            const count = all.filter(({ mine }) => mine).length;
            story.whisper(id, PLAYERS.find(({ name }) => name === newest.with).id, WHISPERS[id][count % WHISPERS[id].length]);
            return true;
        }
        return false;
    }

    // Whoever is asked for a flashback plays along. Returns whether there is one.
    function playPast() {
        const vote = story.votes().list.find(({ kind }) => kind === 'past');
        const asked = vote && friends.find(({ id }) => vote.voters?.includes(id) && !vote.votes[id]);
        if (asked) story.vote(asked.id, 'past', vote.n, 'yes');
        const scene = story.past();
        const partner = scene && friends.find(({ id }) => scene.who.includes(id));
        if (partner && !scene.saving) {
            const mine = scene.lines.filter(({ who }) => who === partner.id).length;
            if (scene.lines.length && scene.lines.at(-1).who !== partner.id) story.recall(partner.id, { do: 'say', text: MEMORIES[partner.id][mine % MEMORIES[partner.id].length] });
            else if (scene.agreed.includes(YOU) && !scene.agreed.includes(partner.id)) story.recall(partner.id, { do: 'agree' });
        }
        return Boolean(vote || scene);
    }

    // They agree to split up. Those with you answer you, the others play on their own and then wait for you. Returns whether there is a split.
    function playSplit() {
        const vote = story.votes().list.find(({ kind }) => kind === 'split');
        const next = vote && friends.find(({ id }) => !story.isOut(id) && !vote.votes[id]);
        if (next) story.vote(next.id, 'split', vote.n, 'yes');
        if (vote) return true;
        const you = PLAYERS.find(({ id }) => id === YOU).name;
        for (const { id, name } of friends) {
            const view = story.split(id);
            if (!view) return false;
            if (story.isOut(id) || !view.who.length || view.saving || view.back.includes(name)) continue;
            const withYou = view.who.includes(you);
            const parts = view.lines.filter(({ who }) => !who).length;
            if (view.back.includes(you) || (!withYou && parts > 2)) {
                story.part(id, { do: 'back' });
                return true;
            }
            const newest = view.lines.slice(view.lines.findLastIndex(({ who }) => !who) + 1);
            if (!view.canWrite || !parts || (withYou && !view.ready.includes(you) && !newest.some(({ who }) => who === you))) continue;
            if (!newest.some(({ who }) => who === name)) story.part(id, { do: 'say', text: APART[id][(parts - 1) % APART[id].length] });
            else if (!view.ready.includes(name)) story.part(id, { do: 'ready' });
            else continue;
            return true;
        }
        return true;
    }

    function act() {
        timer = 0;
        if (state.phase !== 'writing' || whisperBack() || playPast() || playSplit() || skipTime()) return;
        const inOrder = state.order === 'round';
        // Until you act, the last reply stays on top, so its other versions can be tried.
        if (!inOrder && !state.posted.includes(YOU) && !state.ready.includes(YOU)) return;
        const mine = inOrder ? friends.filter(friend => story.turns.current()?.id === friend.id) : friends.filter(friend => !story.isOut(friend.id));
        const quiet = mine.find(friend => !state.posted.includes(friend.id));
        if (quiet) {
            const count = said.get(quiet.id) ?? 0;
            said.set(quiet.id, count + 1);
            story.post(quiet.id, LINES[quiet.id][count % LINES[quiet.id].length]);
            return;
        }
        const next = mine.find(friend => !state.ready.includes(friend.id));
        if (next) story.ready(next.id);
    }

    story.subscribe(() => {
        if (!timer && state.phase === 'writing') timer = setTimeout(act, FRIEND_MS);
    });
    const stopGames = playSampleGames(story, friends, YOU);
    return () => {
        clearTimeout(timer);
        stopGames();
    };
}

export function openSampleStory() {
    showSamplePeople();
    setLine(NARRATOR, { text: 'I was told three. How delightful. Someone lied to me.', clip: '', page: '' });
    openStory({
        title: NARRATOR,
        avatar: KING.src,
        players: PLAYERS,
        youId: YOU,
        chat: createSampleChat(),
        talk: sampleTalk(PLAYERS, YOU),
        sourceFor: mode => (mode.id === 'classic' ? classicFight : sampleFight)('king'),
        onStart: playFriends,
    });
}
