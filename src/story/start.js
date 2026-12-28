// Opens the roleplay screen on a real chat, or on the story of the host whose room this player is in.
import { createTalk } from '../combat/chat.js';
import { chatDuel, chatFight } from '../combat/session.js';
import { getCards, getOpenCard, getPersona, getPersonaDescription } from '../host.js';
import { countLasting } from '../fate.js';
import { createRoom } from '../room.js';
import { getWorld } from '../world.js';
import { createAppChat, openCardChat } from './app-chat.js';
import { describeKnown } from './codex.js';
import { createRemoteStory, shareStory } from './share.js';
import { describeLooks } from './tracker.js';
import { openStory } from './ui.js';

// The screen of the fight has to be there before it can shake.
const FEAR_MS = 1500;

// Shows the chat that is open in the app right now. Without a waiting room before it, friends can still be invited from the screen itself.
export function openChatStory(given = null) {
    const key = getOpenCard();
    if (!key) throw new Error('Open a chat with a character first. Group chats are not supported yet.');
    if (document.getElementById('reading_room')) return;
    const card = getCards().find(item => item.key === key);
    const room = given ?? createRoom({ ...getPersona(), description: getPersonaDescription() });
    if (!given && card) room.setCard(card);
    const { players, youId } = room.state;
    const talk = createTalk(youId);
    const chat = createAppChat();
    let share = null;
    let running = null;
    const fightWith = (book, tracker) => ({
        book, tracker,
        lasting: name => countLasting(chat.slot()?.read() ?? chat.trackerBefore(), name),
        records: () => [describeLooks(chat.slot()?.read() ?? chat.trackerBefore()), describeKnown(book)].filter(Boolean).join('\n'),
        people: players, youId, talk, channel: share.fights,
        onFear: id => setTimeout(() => running?.scare(id), FEAR_MS),
    });
    openStory({
        key, players, youId, room, talk,
        title: card?.name ?? 'Roleplay',
        avatar: card?.avatar,
        chat,
        world: getWorld(key),
        sourceFor: (mode, book, tracker) => chatFight(mode, fightWith(book, tracker)),
        duelFor: (pair, book, tracker) => chatDuel({ ...fightWith(book, tracker), pair }),
        onBackground: () => share?.showBackground(),
        onStart(story) {
            running = story;
            share = shareStory({ story, room, key, talk });
            room.begin();
            return () => share.close();
        },
    });
}

export function openRemoteStory(room) {
    const remote = createRemoteStory(room);
    const { players, youId, card } = room.state;
    openStory({ remote, room, players, youId, talk: remote.talk, title: card?.name || 'Roleplay' });
}

export const prepareChat = openCardChat;
