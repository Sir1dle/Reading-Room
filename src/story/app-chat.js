// The open SillyTavern chat, as the roleplay screen sees it. Replies come from the app itself, so the preset, regex and lorebooks all apply.
import { useBooks } from '../lorebooks.js';
import { storePicture } from '../painter.js';
import { askAI, getCards, getCardText, getOpenCard, getOwnAPI, getPersona, getPersonaId, getStory, readCard } from '../host.js';
import { isOn } from '../ideas.js';
import { getSettings } from '../settings.js';
import { liveStory, splitThoughts } from './thinking.js';

const context = () => globalThis.SillyTavern.getContext();
const events = () => context().eventTypes ?? context().event_types;

const STATS = 'readingRoom';
const SUMMARY = 'readingRoomSummary';
const SESSIONS = 'readingRoomSessions';
const WILLS = 'readingRoomWills';
const WHISPERS = 'readingRoomWhispers';
const PAST = 'readingRoomPast';
const QUOTES = 'readingRoomQuotes';
const SPLIT = 'readingRoomSplit';
const NOTE_IN_CHAT = 1;
const USER_INPUT = 1;
const NO_NAMES = -1;
const SHOWN = 40;
const DEFAULT_AVATAR = 'img/user-default.png';
const CHANGES = ['MESSAGE_SENT', 'MESSAGE_RECEIVED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED', 'MESSAGE_DELETED', 'CHAT_CHANGED'];
// SillyTavern reads streamed text in the format of the selected source, and these do not use the OpenAI format.
const OTHER_FORMATS = ['claude', 'makersuite', 'vertexai', 'cohere'];

const isReply = message => Boolean(message) && !message.is_user && !message.is_system;
const swipeOf = message => message.swipe_id ?? 0;

// A new swipe starts as a copy of the old one, so stats only count for the swipe they were made for.
function readStats(message) {
    const saved = message.extra?.[STATS];
    return saved?.swipe === swipeOf(message) ? saved.tracker : null;
}

// Opens the chat of a card, or starts a new one with it.
export async function openCardChat(key, { fresh = false } = {}) {
    const index = context().characters.findIndex(card => card.avatar === key);
    if (index < 0) throw new Error('That character card could not be found.');
    if (getOpenCard() !== key) await context().selectCharacterById(index);
    if (getOpenCard() !== key) throw new Error('The chat could not be opened. Wait until the app is done writing or saving, then try again.');
    if (!fresh) return;
    const old = context().chatId;
    await context().executeSlashCommandsWithOptions('/newchat');
    if (context().chatId === old) throw new Error('A new chat could not be started.');
}

// The regex scripts the host uses on typed messages.
async function applyRegex(text) {
    try {
        const { getRegexedString } = await import('/scripts/extensions/regex/engine.js');
        return getRegexedString(text, USER_INPUT);
    } catch {
        return text;
    }
}

function hostPicture() {
    const id = getPersonaId();
    const { powerUserSettings, getThumbnailUrl } = context();
    return id && powerUserSettings?.personas?.[id] ? getThumbnailUrl?.('persona', id) : '';
}

const friendPictures = new Map();

// A friend's picture arrives as data. It is saved once, so it does not end up inside every message of the chat.
function friendPicture({ name, avatar }) {
    if (!avatar?.startsWith('data:')) return avatar || DEFAULT_AVATAR;
    if (!friendPictures.has(avatar)) {
        friendPictures.set(avatar, fetch(avatar).then(response => response.blob()).then(blob => storePicture(blob, name)).catch(() => {
            friendPictures.delete(avatar);
            return DEFAULT_AVATAR;
        }));
    }
    return friendPictures.get(avatar);
}

// Sends the story request to the Roleplay AI's own API, when one is filled in.
function useOwnAPI() {
    const own = getOwnAPI('story');
    if (!own) return () => {};
    const { mainApi, chatCompletionSettings: settings, eventSource } = context();
    if (mainApi !== 'openai') throw new Error('The Roleplay AI can only use its own API while the app is set to Chat Completion.');
    if (!globalThis.__TAURITAVERN__ && settings?.stream_openai && OTHER_FORMATS.includes(settings.chat_completion_source)) {
        throw new Error('The Roleplay AI has its own API, but the app expects a different format. Turn off streaming in your preset, or choose an OpenAI-compatible source as your main connection.');
    }
    const name = events().CHAT_COMPLETION_SETTINGS_READY;
    const change = data => {
        if (data.type === 'quiet') return;
        Object.assign(data, { chat_completion_source: 'openai', reverse_proxy: own.url, proxy_password: own.key, model: own.model, custom_include_body: own.body });
    };
    eventSource.on(name, change);
    return () => eventSource.removeListener(name, change);
}

// Kept with the chat and not on a message, so deleting one does not take it away.
const keptAs = (key, openId) => ({
    read: () => (context().chatId === openId ? context().chatMetadata?.[key] ?? null : null),
    save(value) {
        if (context().chatId !== openId) return;
        context().chatMetadata[key] = structuredClone(value);
        (context().saveMetadata ?? context().saveChat)();
    },
});

export function createAppChat() {
    const noteKeys = new Set();
    // While the AI writes, messages from here on are unfinished and shown as live text instead.
    let unfinished = Infinity;

    const last = () => context().chat.at(-1);
    const openId = context().chatId;

    // Moves everything that is not the story into the thinking block the app has for each message.
    async function hideThoughts() {
        const message = last();
        const { story, thought } = splitThoughts(message.mes);
        if (story === message.mes) return;
        const keep = extra => ({ ...extra, ...(thought ? { reasoning: [extra?.reasoning, thought].filter(Boolean).join('\n\n'), reasoning_type: extra?.reasoning_type ?? 'parsed' } : {}) });
        message.mes = story;
        message.extra = keep(message.extra);
        delete message.extra.display_text;
        const swipe = swipeOf(message);
        if (message.swipes) message.swipes[swipe] = story;
        const info = message.swipe_info?.[swipe];
        if (info) info.extra = structuredClone(message.extra);
        context().updateMessageBlock?.(context().chat.length - 1, message);
        await context().saveChat();
    }

    async function run(action, from, onShow) {
        const onText = text => onShow(isOn('thinking') ? liveStory(String(text ?? '')) : text);
        const { eventSource } = context();
        const restoreAPI = useOwnAPI();
        let restoreBooks = () => {};
        const look = () => JSON.stringify([context().chat.length, last()?.swipe_id, last()?.mes]);
        const before = look();
        // The app would send or run whatever the host has typed in its own message box.
        const box = document.getElementById('send_textarea');
        const draft = box?.value ?? '';
        if (box) box.value = '';
        unfinished = from;
        eventSource.on(events().STREAM_TOKEN_RECEIVED, onText);
        try {
            restoreBooks = useBooks(getOpenCard());
            await action();
            if (isOn('thinking') && look() !== before && isReply(last())) await hideThoughts();
        } finally {
            eventSource.removeListener(events().STREAM_TOKEN_RECEIVED, onText);
            restoreAPI();
            restoreBooks();
            unfinished = Infinity;
            if (box && draft && !box.value) {
                box.value = draft;
                box.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }
        return look() !== before && isReply(last()) && Boolean(last().mes?.trim());
    }

    function pictureOf(message) {
        if (message.force_avatar) return message.force_avatar;
        if (message.is_user) return getPersona().avatar;
        return getCards()[context().characterId]?.avatar ?? '';
    }

    return {
        ask: prompt => askAI('stats', prompt),
        // The whole chat for the summary, which is saved on the messages themselves.
        pages: {
            messages: () => context().chat.map((message, id) => ({ ref: message, id, name: message.name ?? '', text: message.mes ?? '', hidden: Boolean(message.is_system) || !message.mes?.trim(), saved: message.extra?.[SUMMARY] ?? null })),
            save(message, saved) {
                if (!context().chat.includes(message)) return;
                const keep = extra => {
                    const { [SUMMARY]: old, ...rest } = extra ?? {};
                    return saved ? { ...rest, [SUMMARY]: structuredClone(saved) } : rest;
                };
                message.extra = keep(message.extra);
                const info = message.swipe_info?.[swipeOf(message)];
                if (info) info.extra = keep(info.extra);
                context().saveChat();
            },
            ask: prompt => askAI('summary', prompt),
            // On the app's own connection the story has to wait for it.
            isShared: () => getSettings().ai.summary.master,
        },
        // The sessions that ended.
        sessions: { ...keptAs(SESSIONS, openId), ask: prompt => askAI('summary', prompt) },
        wills: keptAs(WILLS, openId),
        whispers: keptAs(WHISPERS, openId),
        past: keptAs(PAST, openId),
        quotes: keptAs(QUOTES, openId),
        // The scenes of a party that is split up. They stay out of the chat until everyone is back, so the app cannot write them itself.
        apart: {
            ...keptAs(SPLIT, openId),
            // Some models put their thoughts in front of the reply.
            ask: async prompt => {
                const reply = await askAI('story', prompt);
                return isOn('thinking') ? splitThoughts(reply).story : reply.replace(/^\s*<think(ing)?>[\s\S]*?<\/think(ing)?>/i, '');
            },
            // The card with its lorebooks.
            world: () => readCard(getOpenCard()).then(({ card }) => card).catch(() => getCardText()),
        },
        story: getStory,
        card: getCardText,
        format: text => context().messageFormatting(text, context().name2, false, false, context().chat.length - 1),
        stop: () => context().stopGeneration(),
        slot() {
            const message = last();
            if (!isReply(message)) return null;
            const swipe = swipeOf(message);
            return {
                read: () => readStats(message),
                write(tracker) {
                    if (!context().chat.includes(message)) return;
                    const saved = { swipe, tracker };
                    if (swipeOf(message) === swipe) message.extra = { ...message.extra, [STATS]: saved };
                    const info = message.swipe_info?.[swipe];
                    if (info) info.extra = { ...info.extra, [STATS]: structuredClone(saved) };
                    context().saveChat();
                },
            };
        },
        // The stats from before the reply that is now last.
        trackerBefore() {
            const { chat } = context();
            const earlier = isReply(chat.at(-1)) ? chat.slice(0, -1) : chat;
            const message = earlier.findLast(item => isReply(item) && readStats(item));
            return message ? readStats(message) : null;
        },
        // The stats of every reply before the one that is now last, oldest first.
        trackersBefore() {
            const { chat } = context();
            const earlier = isReply(chat.at(-1)) ? chat.slice(0, -1) : chat;
            return earlier.filter(isReply).map(readStats).filter(Boolean);
        },
        onChange(listener) {
            const names = CHANGES.map(name => events()[name]).filter(Boolean);
            const { eventSource } = context();
            names.forEach(name => eventSource.on(name, listener));
            return () => names.forEach(name => eventSource.removeListener(name, listener));
        },
        setNotes(notes) {
            const { setExtensionPrompt } = context();
            noteKeys.forEach(key => setExtensionPrompt(key, '', NOTE_IN_CHAT, 0));
            for (const { id, text, depth } of notes) {
                noteKeys.add(`${STATS}_${id}`);
                setExtensionPrompt(`${STATS}_${id}`, text, NOTE_IN_CHAT, depth);
            }
        },
        reply: onText => run(() => context().generate('normal', { automatic_trigger: true }), context().chat.length, onText),
        async another(onText) {
            const { chat, chatMetadata, swipe } = context();
            if (!isReply(last())) throw new Error('Only the last reply can be written again.');
            if (chat.length === 1 && !chatMetadata.tainted) throw new Error('This opening comes from the card. Write something first, then the AI can reply.');
            return run(() => swipe.to(null, 'right', { forceSwipeId: last().swipes?.length ?? 1 }), chat.length - 1, onText);
        },
        async swipe(step) {
            const message = last();
            const target = swipeOf(message) + step;
            if (!isReply(message) || target < 0 || target >= (message.swipes?.length ?? 1)) return;
            await context().swipe.to(null, step > 0 ? 'right' : 'left', { forceSwipeId: target });
        },
        // The same steps the app takes for a message typed by the host.
        async post(player, text) {
            const { chat, chatCompletionSettings, eventSource, mainApi, name1, substituteParams } = context();
            const cleaned = await applyRegex(text);
            const message = { name: player.host ? name1 : player.name, is_user: true, is_system: false, send_date: new Date().toISOString(), extra: {} };
            if (player.host) {
                // Macros can read the host's own data, so they only work in the host's messages.
                message.mes = substituteParams(cleaned);
                const picture = hostPicture();
                if (picture) message.force_avatar = picture;
            } else {
                // With names turned off in the preset, the AI could not tell the players apart.
                const nameless = mainApi === 'openai' && chatCompletionSettings?.names_behavior === NO_NAMES;
                message.mes = nameless ? `${player.name}: ${cleaned}` : cleaned;
                message.force_avatar = await friendPicture(player);
            }
            context().chatMetadata.tainted = true;
            chat.push(message);
            const id = chat.length - 1;
            await context().saveChat();
            await eventSource.emit(events().MESSAGE_SENT, id);
            context().addOneMessage(message);
            await eventSource.emit(events().USER_MESSAGE_RENDERED, id);
        },
        async edit(id, text) {
            const { chat, eventSource, updateMessageBlock } = context();
            const message = chat[id];
            if (!message) throw new Error('That message is not there anymore.');
            message.mes = text;
            // A translation or other shown text belongs to the old words.
            if (message.extra?.display_text) delete message.extra.display_text;
            if (message.swipes) message.swipes[swipeOf(message)] = text;
            await eventSource.emit(events().MESSAGE_EDITED, id);
            updateMessageBlock?.(id, message);
            await eventSource.emit(events().MESSAGE_UPDATED, id);
            await context().saveChat();
        },
        async remove(id) {
            const { deleteMessage, executeSlashCommandsWithOptions } = context();
            if (deleteMessage) await deleteMessage(id);
            else await executeSlashCommandsWithOptions(`/cut ${id}`);
        },
        messages() {
            const { chat, messageFormatting } = context();
            return chat
                .map((message, id) => ({ message, id }))
                .filter(({ message, id }) => !message.is_system && id < unfinished)
                .slice(-SHOWN)
                .map(({ message, id }) => {
                    const text = message.extra?.display_text ?? message.mes ?? '';
                    return {
                        id, text,
                        raw: message.mes ?? '',
                        name: message.name,
                        avatar: pictureOf(message),
                        player: message.is_user,
                        swipe: swipeOf(message),
                        swipes: message.swipes?.length ?? 1,
                        html: () => messageFormatting(text, message.name, false, message.is_user, id),
                    };
                });
        },
    };
}
