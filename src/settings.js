// The room's saved choices. They live in SillyTavern's own settings, or in the browser when previewing.
const KEY = 'readingRoom';
const PREVIEW_KEY = 'reading-room-settings';

const DEFAULTS = {
    leveling: false,
    // Level, XP and max potential, by persona name.
    growth: {},
    // What each persona rolled, by character card and then by name. See tiers.js.
    cardRolls: {},
    // The animations of moves that evolved, by player and move. See story/signature.js.
    animations: {},
    // The phobia each of your own personas has, by name. It never leaves this device except to the host's AI. See story/phobia.js.
    fears: {},
    // Names of the personas whose phobia was picked at random, so it stays covered on the screen.
    coveredFears: [],
    // Ids of the ideas that are switched on, and the chosen setting of those that have one. See ideas.js.
    ideas: { on: [], options: {} },
    // Where the adaptive difficulty stands now.
    adaptive: 'normal',
    // What the AI found out about each world, by character card.
    worlds: {},
    // Looks up pictures of known characters from games, shows and books.
    pictures: true,
    // Who makes new pictures: "off", "app" for the app's own Image Generation, or "own" for the API below.
    paint: { use: 'off', people: true, url: '', key: '', model: '' },
    // What the host chose for the story of each character card. See getStoryChoices.
    stories: {},
    music: { on: false, volume: 50, loop: true, findBoss: true, story: null, boss: null },
    // "notesOff" holds the ids of prompt notes the host turned off, "folded" the names of people whose stats are closed.
    story: { order: 'free', stats: true, notesOff: [], folded: [] },
    // "master" means the job uses the app's own connection, the master key. Otherwise it uses the API typed in here.
    // "quick" turns off the thinking of DeepSeek models.
    ai: {
        story: { master: true, url: '', key: '', model: '', quick: false },
        stats: { master: true, url: '', key: '', model: '', quick: true },
        fight: { master: true, url: '', key: '', model: '', quick: true },
        world: { master: true, url: '', key: '', model: '', quick: true },
        music: { master: true, url: '', key: '', model: '', quick: true },
        summary: { master: true, url: '', key: '', model: '', quick: true },
    },
};

const context = () => globalThis.SillyTavern?.getContext?.() ?? null;
let preview = null;

function fill(target, defaults) {
    for (const [key, value] of Object.entries(defaults)) {
        if (Array.isArray(value)) {
            if (!Array.isArray(target[key])) target[key] = [...value];
            continue;
        }
        const nested = value && typeof value === 'object';
        if (nested && (!target[key] || typeof target[key] !== 'object')) target[key] = {};
        if (nested) fill(target[key], value);
        else if (target[key] === undefined) target[key] = value;
    }
    return target;
}

function readPreview() {
    try {
        return JSON.parse(localStorage.getItem(PREVIEW_KEY)) ?? {};
    } catch {
        return {};
    }
}

// Older versions had one roll for each name. Every card that was already used keeps it.
function updateRolls(settings) {
    const { rolls } = settings;
    if (!rolls) return;
    delete settings.rolls;
    settings.cardRolls ??= {};
    for (const key of Object.keys({ ...settings.stories, ...settings.worlds })) settings.cardRolls[key] = { ...rolls, ...settings.cardRolls[key] };
}

// Older versions had one switch, "shared", for all jobs together.
function update(settings) {
    updateRolls(settings);
    const { ai } = settings;
    if (typeof ai?.shared !== 'boolean') return settings;
    for (const job of Object.keys(DEFAULTS.ai)) {
        const api = ai[job];
        if (api) api.master ??= ai.shared || !(api.url || api.key || api.model);
    }
    delete ai.shared;
    return settings;
}

export function getSettings() {
    const saved = context()?.extensionSettings;
    if (saved) return fill(update(saved[KEY] ??= {}), DEFAULTS);
    preview ??= fill(update(readPreview()), DEFAULTS);
    return preview;
}

// "kind" says if the card is one "character" or a "world": "chosen" by the host, "seen" by the AI.
// "books" says which lorebooks were turned on or off for this story, by name. "pictures" holds chosen pictures by lower-case name, empty for none.
// "voices" holds the voice and gender each enemy speaks with, by lower-case name. "lines" holds what the wiki says they say, see wiki.js.
export function getStoryChoices(key) {
    return fill(getSettings().stories[key || 'none'] ??= {}, { kind: { chosen: '', seen: '' }, books: {}, background: { file: '', src: '' }, pictures: {}, voices: {}, lines: {} });
}

export function saveSettings() {
    const ctx = context();
    if (ctx?.extensionSettings) ctx.saveSettingsDebounced?.();
    else localStorage.setItem(PREVIEW_KEY, JSON.stringify(getSettings()));
}
