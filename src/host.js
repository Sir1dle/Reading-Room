// Everything that touches SillyTavern lives here and in story/app-chat.js, so the rest also runs in preview.html.
import { readBooks } from './lorebooks.js';
import { getSettings } from './settings.js';

const context = () => globalThis.SillyTavern?.getContext?.() ?? null;
const NOTE_KEY = 'readingRoom';
const NOTE_IN_CHAT = 1;
const NOTE_DEPTH = 4;
const REPLY_TOKENS = 8000;

export const inApp = () => Boolean(context());
export const isChatOpen = () => Boolean(context()?.chatId);

// The app's own persona code, once a persona was picked here. Its list on the page only holds the personas of the page that is open there.
let personaCode = null;

export const getPersonaId = () => personaCode?.user_avatar
    || document.querySelector('#user_avatar_block .avatar-container.selected')?.getAttribute('data-avatar-id') || '';

export function getPersona() {
    const picked = personaCode && getPersonas().find(({ key }) => key === personaCode.user_avatar);
    const sent = document.querySelectorAll('#chat .mes[is_user="true"] .avatar img');
    const avatar = document.querySelector('#user_avatar_block .avatar-container.selected img') ?? sent[sent.length - 1];
    return {
        name: context()?.name1 || 'You',
        avatar: picked?.avatar || (avatar?.src ?? ''),
    };
}

export function getPersonas() {
    const ctx = context();
    if (!ctx) return ['You', 'Rin', 'Sable'].map(name => ({ key: name, name, avatar: '', description: '' }));
    const { personas, persona_descriptions: about } = ctx.powerUserSettings ?? {};
    return Object.entries(personas ?? {}).filter(([, name]) => name).map(([key, name]) => ({
        key, name,
        avatar: ctx.getThumbnailUrl?.('persona', key) ?? `/thumbnail?type=persona&file=${encodeURIComponent(key)}`,
        description: String(about?.[key]?.description ?? '').slice(0, 4000),
    }));
}

export async function setPersona(key) {
    if (!inApp()) return;
    personaCode ??= await import('/scripts/personas.js');
    await personaCode.setUserAvatar(key, { toastPersonaNameChange: false });
    if (personaCode.user_avatar !== key) throw new Error('Your persona could not be changed.');
}

export async function readPersonaKey() {
    if (!inApp()) return '';
    try {
        personaCode ??= await import('/scripts/personas.js');
        return personaCode.user_avatar;
    } catch {
        // Another app may keep its personas elsewhere. The story still starts, with the persona that app picks.
        return '';
    }
}

// The app picks the persona of a chat a moment after opening it, which would replace this one. Saving it with the chat makes both agree.
export async function keepPersona(key) {
    const ctx = context();
    if (!ctx || !key) return;
    ctx.chatMetadata.persona = key;
    await (ctx.saveMetadata ?? ctx.saveChat)();
    await setPersona(key);
}

// The app shows small copies of its pictures. This turns the address of one into that of the original.
export function fullPicture(src) {
    const match = /\/thumbnail\?(.*)$/.exec(src ?? '');
    if (!match) return src ?? '';
    const query = new URLSearchParams(match[1]);
    const folder = { avatar: '/characters/', persona: '/User Avatars/' }[query.get('type')];
    return folder && query.get('file') ? folder + encodeURIComponent(query.get('file')) : src;
}

export function getPersonaDescription() {
    return String(context()?.powerUserSettings?.persona_description ?? '').slice(0, 4000);
}

export function getStory() {
    const messages = (context()?.chat ?? []).filter(message => !message.is_system && message.mes);
    return messages.slice(-20).map(message => `${message.name}: ${message.mes}`).join('\n\n').slice(-14000);
}

export function getCardText(max = 8000) {
    const ctx = context();
    const card = ctx?.characters?.[ctx.characterId];
    if (!card) return '';
    return [card.name, card.description, card.personality, card.scenario].filter(Boolean).join('\n').slice(0, max);
}

// The card of the open chat. Its file name is used because two cards can share a name.
export function getOpenCard() {
    const ctx = context();
    return ctx?.characters?.[ctx.characterId]?.avatar ?? '';
}

// Everything the world scan reads. The story is only known when this card's chat is the open one.
export async function readCard(key) {
    const ctx = context();
    const index = ctx?.characters?.findIndex(card => card.avatar === key) ?? -1;
    if (index < 0) throw new Error('That character card could not be found.');
    await ctx.unshallowCharacter?.(String(index));
    const card = context().characters[index];
    const parts = [card.name, card.description, card.personality, card.scenario, card.first_mes];
    if (ctx.loadWorldInfo) parts.push(...await readBooks(key));
    return { card: parts.filter(Boolean).join('\n').slice(0, 20000), story: key === getOpenCard() ? getStory() : '' };
}

export function setStoryNote(note) {
    context()?.setExtensionPrompt?.(NOTE_KEY, note, NOTE_IN_CHAT, NOTE_DEPTH);
}

const JOB_NAMES = { story: 'Roleplay AI', stats: 'Stats AI', fight: 'Fighting AI', world: 'World AI', music: 'Music AI', summary: 'Summary AI' };

// The API typed in for a job, or null when that job uses the master key, which is the app's own connection.
export function getOwnAPI(job) {
    const api = getSettings().ai[job];
    if (api.master) return null;
    const url = api.url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
    const key = api.key.trim();
    const model = api.model.trim();
    if (!url || !model) throw new Error(`The ${JOB_NAMES[job]} is not using the master key, so it needs its own base URL and model name. Fill them in under Setup, or turn its master key back on.`);
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) throw new Error(`The base URL of the ${JOB_NAMES[job]} must start with https:// or http://.`);
    // DeepSeek thinks before each answer unless told not to. Other APIs may refuse this setting.
    const quick = api.quick && /deepseek/i.test(`${url} ${model}`);
    return { url, key, model, body: quick ? JSON.stringify({ thinking: { type: 'disabled' } }) : '' };
}

// The app changes its own reply length while it builds a request. Two built at once would leave it changed, so they take turns until each is sent.
let building = Promise.resolve();
async function askMaster(ctx, request) {
    const before = building;
    let done;
    building = new Promise(resolve => { done = resolve; });
    await before;
    const types = ctx.eventTypes ?? ctx.event_types ?? {};
    const names = [types.CHAT_COMPLETION_SETTINGS_READY, types.GENERATE_AFTER_DATA].filter(Boolean);
    // The app puts its length back while it handles the same event, so the next one starts just after that.
    const sent = () => { setTimeout(done); };
    names.forEach(name => ctx.eventSource?.on(name, sent));
    try {
        return await ctx.generateRaw(request);
    } finally {
        names.forEach(name => ctx.eventSource?.removeListener(name, sent));
        done();
    }
}

// "job" is story, stats, fight, world, music or summary. Each can use its own API.
export async function askAI(job, prompt, { search = false } = {}) {
    const ctx = context();
    const own = getOwnAPI(job);
    if (own) {
        if (!ctx?.ChatCompletionService) throw new Error('This only works inside SillyTavern or TauriTavern.');
        // Both apps only take a key along with the request when it is sent as an OpenAI proxy.
        const reply = await ctx.ChatCompletionService.processRequest({
            messages: [{ role: 'user', content: prompt }],
            model: own.model,
            chat_completion_source: 'openai',
            reverse_proxy: own.url,
            proxy_password: own.key,
            max_tokens: REPLY_TOKENS,
            ...(own.body ? { custom_include_body: own.body } : {}),
            ...(search ? { enable_web_search: true } : {}),
        }, {});
        return reply?.content ?? '';
    }
    if (!ctx?.generateRaw) throw new Error('No AI connection is available here.');
    return askMaster(ctx, { prompt, responseLength: REPLY_TOKENS, trimNames: false });
}

// Sources whose model box in the app is not simply named after them.
const MODEL_BOXES = { makersuite: '#model_google_select', custom: '#custom_model_id', azure_openai: '#azure_openai_model' };

function modelBox() {
    const ctx = context();
    if (ctx?.mainApi !== 'openai') return null;
    const source = ctx.chatCompletionSettings?.chat_completion_source ?? '';
    return document.querySelector(MODEL_BOXES[source] ?? `#model_${source}_select`);
}

const change = (box, value, type) => {
    box.value = value;
    box.dispatchEvent(new Event(type, { bubbles: true }));
};

// "typed" means any name can be entered. "locked" means it can only be changed in the app itself.
export function getModels() {
    const ctx = context();
    if (!ctx) return { value: 'Preview model', options: ['Preview model', 'Second preview model'].map(name => ({ value: name, label: name })) };
    const box = modelBox();
    if (!box) return { value: ctx.mainApi || 'No connection', options: [], locked: true };
    const typed = box.tagName !== 'SELECT';
    const list = typed ? document.querySelector('#model_custom_select') : box;
    const options = [...(list?.options ?? [])]
        .filter(option => option.value && !option.value.startsWith('__'))
        .map(option => ({ value: option.value, label: option.textContent.trim() || option.value }));
    return { value: box.value || ctx.getChatCompletionModel?.() || '', options, typed, locked: Boolean(box.readOnly || box.disabled) };
}

const CONNECT_STEP_MS = 500;
const CONNECT_STEPS = 30;
let connecting = 0;

function writeModel(box, value) {
    // The app copies the list next to this box into it when it connects, which would bring the old model back.
    const known = box.id === 'custom_model_id' && document.querySelector('#model_custom_select');
    if (known) known.value = [...known.options].some(option => option.value === value) ? value : '';
    change(box, value, box.tagName === 'SELECT' ? 'change' : 'input');
}

// Returns whether the app is connected with this model, or null when another change came in between.
export async function setModel(value, { connect = true } = {}) {
    const box = modelBox();
    if (!box || !value) return null;
    const turn = ++connecting;
    writeModel(box, value);
    const isOnline = () => (context().onlineStatus ?? 'no_connection') !== 'no_connection';
    const plug = document.querySelector('#api_button_openai');
    if (!connect || !plug) return null;
    // The app only connects by itself when a model is picked from a list while it is online.
    if (box.tagName === 'SELECT' && isOnline()) return true;
    plug.click();
    for (let step = 0; step < CONNECT_STEPS; step++) {
        await new Promise(resolve => setTimeout(resolve, CONNECT_STEP_MS));
        if (turn !== connecting || modelBox() !== box) return null;
        if (box.value !== value) writeModel(box, value);
        if (step > 0 && !plug.classList.contains('disabled') && isOnline()) return true;
    }
    return false;
}

export function getPresets() {
    const ctx = context();
    if (!ctx) return { value: 'Preview preset', options: ['Preview preset', 'Second preview preset'] };
    const manager = ctx.getPresetManager?.();
    return { value: manager?.getSelectedPresetName?.() ?? '', options: manager?.getAllPresets?.() ?? [] };
}

export async function setPreset(name) {
    const manager = context()?.getPresetManager?.();
    if (!manager) return;
    const value = manager.findPreset(name);
    if (value === undefined) throw new Error('That preset could not be found.');
    await manager.selectPreset(value);
}

// The scripts that may run right now: everyone's, the open card's and the preset's.
export async function getRegex() {
    if (!inApp()) return [{ id: 'preview', name: 'Preview script', on: true }];
    const { getRegexScripts } = await import('/scripts/extensions/regex/engine.js');
    return getRegexScripts({ allowedOnly: true }).map(script => ({ id: script.id, name: script.scriptName || 'Unnamed script', on: !script.disabled, script }));
}

export async function setRegex(entry, on) {
    entry.on = on;
    if (!entry.script) return;
    // The app's own switch also saves the script and redraws the chat.
    const box = document.getElementById(entry.id)?.querySelector('.disable_regex');
    if (box) {
        box.checked = !on;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        return;
    }
    const { getScriptsByType, saveScriptsByType, SCRIPT_TYPES } = await import('/scripts/extensions/regex/engine.js');
    const type = Object.values(SCRIPT_TYPES).find(item => getScriptsByType(item).includes(entry.script));
    if (type === undefined) throw new Error('That script could not be found.');
    entry.script.disabled = !on;
    await saveScriptsByType(getScriptsByType(type), type);
}
export function getCards() {
    const ctx = context();
    if (!ctx) {
        return ['The Archivist', 'Captain Vale', 'The Innkeeper'].map(name => ({ key: name, name, avatar: '' }));
    }
    return (ctx.characters ?? []).map(card => ({
        key: card.avatar,
        name: card.name,
        avatar: card.avatar && card.avatar !== 'none'
            ? ctx.getThumbnailUrl?.('avatar', card.avatar) ?? `/thumbnail?type=avatar&file=${encodeURIComponent(card.avatar)}`
            : '',
    }));
}

export const getOpenAvatar = () => getCards()[context()?.characterId]?.avatar ?? '';

// The picture of the card this fighter came from, if there is one.
export function findAvatar(name, { exact: onlyExact = false } = {}) {
    const ctx = context();
    if (!ctx) return '';
    const wanted = name.trim().toLowerCase();
    const cards = getCards();
    const exact = cards.find(card => card.name?.trim().toLowerCase() === wanted);
    if (exact || onlyExact) return exact?.avatar ?? '';
    // The open card also counts when only the first name or a longer form of the name is used.
    const open = cards[ctx.characterId];
    const openName = open?.name?.trim().toLowerCase();
    return openName && (wanted.startsWith(`${openName} `) || openName.startsWith(`${wanted} `)) ? open.avatar : '';
}
