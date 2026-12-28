// Which lorebooks count in a story. The app's own selection is the starting point and is never changed.
import { getStoryChoices, saveSettings } from './settings.js';

const ENTRY_MAX = 3000;
const LORE_MAX = 12000;
// These are written without spaces, so a name can sit right inside other text.
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

const context = () => globalThis.SillyTavern?.getContext?.() ?? null;
const SAMPLE = [{ name: 'The Dark Palace', from: 'card' }, { name: 'Court etiquette', from: 'global' }, { name: 'Unrelated world', from: '' }];

// The books the app would use by itself, and why.
async function usedByApp(key) {
    const ctx = context();
    const used = new Map();
    const add = (names, from) => [names].flat().filter(Boolean).forEach(name => { if (!used.has(name)) used.set(name, from); });
    const card = ctx.characters?.find(item => item.avatar === key);
    const isOpen = Boolean(card) && ctx.characters[ctx.characterId] === card;
    add(card?.data?.extensions?.world, 'card');
    if (isOpen) add(ctx.chatMetadata?.world_info, 'chat');
    add(ctx.powerUserSettings?.persona_description_lorebook, 'persona');
    try {
        const { selected_world_info: selected, world_info: info } = await import('/scripts/world-info.js');
        add(info?.charLore?.find(item => item.name === key.replace(/\.[^.]+$/, ''))?.extraBooks, 'card');
        add(selected, 'global');
    } catch {
        // Without the app's list, only the books above are known to be in use.
    }
    return used;
}

// Every book the host has: { name, from, on }. "from" is empty for books the app would not use here.
export async function getBooks(key) {
    const { books } = getStoryChoices(key);
    const ctx = context();
    if (!ctx) return SAMPLE.map(book => ({ ...book, on: books[book.name] ?? Boolean(book.from) }));
    const used = await usedByApp(key);
    const names = [...new Set([...used.keys(), ...(ctx.getWorldInfoNames?.() ?? [])])];
    return names
        .map(name => ({ name, from: used.get(name) ?? '', on: books[name] ?? used.has(name) }))
        .sort((a, b) => Boolean(b.from) - Boolean(a.from) || a.name.localeCompare(b.name));
}

export function setBook(key, { name, from }, on) {
    const { books } = getStoryChoices(key);
    // Only differences are kept, so later changes in the app still count.
    if (on === Boolean(from)) delete books[name];
    else books[name] = on;
    saveSettings();
}

async function readBook(name) {
    const book = await context().loadWorldInfo(name);
    return Object.values(book?.entries ?? {}).map(({ uid, ...rest }) => ({ uid, world: name, ...rest }));
}

async function readEntries(key) {
    const names = (await getBooks(key)).filter(book => book.on).map(book => book.name);
    const books = await Promise.all(names.map(name => readBook(name).catch(() => [])));
    return books.flat().filter(entry => !entry.disable && entry.content);
}

// The text of the books that count, for the world scan.
export async function readBooks(key) {
    return (await readEntries(key)).map(entry => entry.content);
}

// Where a story last mentions a lorebook keyword, or -1. Keywords can also be written as /regex/flags.
function lastMention(story, keyword) {
    const word = String(keyword).trim();
    if (!word) return -1;
    try {
        const [, pattern, flags] = /^\/(.+)\/([a-z]*)$/s.exec(word) ?? [];
        const plain = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const search = pattern ? new RegExp(pattern, `${flags.replace(/[gy]/g, '')}g`)
            : new RegExp(NO_SPACES.test(word) ? plain : `(?<![\\p{L}\\p{N}])${plain}(?![\\p{L}\\p{N}])`, 'giu');
        return [...story.matchAll(search)].at(-1)?.index ?? -1;
    } catch {
        return -1;
    }
}

// What the books say about whoever and whatever a story mentions, latest first. Entries that always count fill the rest.
export async function readMentioned(key, story) {
    if (!context()?.loadWorldInfo) return '';
    const found = (await readEntries(key))
        .map(entry => ({ entry, at: Math.max(-1, ...[entry.key].flat().filter(Boolean).map(word => lastMention(story, word))) }))
        .filter(({ entry, at }) => at >= 0 || entry.constant)
        .sort((a, b) => b.at - a.at);
    let left = LORE_MAX;
    const parts = [];
    for (const { entry } of found) {
        const part = [entry.comment, entry.content].filter(Boolean).join(': ').slice(0, ENTRY_MAX);
        if (part.length > left) continue;
        left -= part.length;
        parts.push(part);
    }
    return parts.join('\n\n');
}

// Applies the host's choice while the AI writes. Returns a function that stops it.
export function useBooks(key) {
    const { books } = getStoryChoices(key);
    const { eventSource, eventTypes, event_types: oldTypes } = context();
    const name = (eventTypes ?? oldTypes)?.WORLDINFO_ENTRIES_LOADED;
    const choices = Object.entries(books);
    if (!choices.length) return () => {};
    if (!name) throw new Error('This version of the app does not let the story choose its own lorebooks. Update the app, or undo your lorebook changes under Setup.');
    const change = async lore => {
        const lists = [lore.globalLore, lore.characterLore, lore.chatLore, lore.personaLore].filter(Array.isArray);
        // The app goes on with these same lists, so they are changed in place.
        for (const list of lists) list.splice(0, list.length, ...list.filter(entry => books[entry.world] !== false));
        const loaded = new Set(lists.flat().map(entry => entry.world));
        for (const [book, on] of choices) {
            if (on && !loaded.has(book)) lore.globalLore.push(...await readBook(book).catch(() => []));
        }
    };
    eventSource.on(name, change);
    return () => eventSource.removeListener(name, change);
}
