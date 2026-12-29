// Pictures for people who have none. The host's choice always comes first.
// A card about one character uses that card's own picture and never searches. A world card looks up art of known characters first.
// After that comes a painted picture, if the host has an image AI.
// Nobody gets art that is only roughly like them. Without a sure match, the drawn figure stays.
import { findAvatar, fullPicture, getOpenAvatar, getOpenCard } from './host.js';
import { canPaint, paint, storePicture } from './painter.js';
import { list, text } from './reply.js';
import { getSettings, getStoryChoices, saveSettings } from './settings.js';

const TIMEOUT_MS = 9000;
const WAIT_MS = 12000;
const PAINT_WAIT_MS = 4000;
const LOOK_MAX = 400;
const WEARS_MAX = 8;
const WEARS_GAIN = 1.5;
const OTHER_FORM_COST = 3;
const SAME_PERSON_SHARE = 0.8;
const CARD_KINDS = ['character', 'world'];
// Words that say nothing about which form or outfit is meant.
const VAGUE = ['the', 'form', 'version', 'ver', 'mode', 'outfit', 'costume', 'clothes', 'his', 'her', 'their'];
// Tags that make a poor portrait, and tags that make a good one.
const POOR = {
    chibi: 5, comic: 6, '4koma': 6, multiple_views: 5, meme: 5, parody: 4, sketch: 2, monochrome: 2, greyscale: 1, speech_bubble: 3, english_text: 5, character_name: 3, copyright_name: 3, cover: 4, multiple_persona: 4, zoom_layer: 4, chinese_text: 3, japanese_text: 3, korean_text: 3, translation_request: 2,
    from_behind: 3, back: 2, no_head: 9, head_out_of_frame: 9, faceless: 2, silhouette: 1, plushie: 4, stuffed_toy: 3, reference_sheet: 5, character_sheet: 5, pixel_art: 2, text_focus: 6, swimsuit: 6, bikini: 6, lingerie: 8, cleavage: 3, underwear: 8, food: 2, furry: 6, cosplay: 9, alternate_costume: 3, genderswap: 9,
};
const GOOD = { looking_at_viewer: 1, upper_body: 1, portrait: 1, cowboy_shot: 1, serious: 0.5, glowing_eyes: 0.5, simple_background: 0.5, official_art: 1.5 };

const found = new Map();
const samples = new Map();
const listeners = new Set();
let problem = '';
let queue = Promise.resolve();

const idOf = name => name.trim().toLowerCase();
const asTag = value => text(value, 80).toLowerCase().replace(/\s+/g, '_').replace(/[*~,]/g, '');
const words = value => value.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2 && word !== 'the');
const tagWords = value => value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const changed = name => listeners.forEach(listener => listener(idOf(name)));

export const CARD_FORMAT = '"card":"character|world"';
export const CARD_RULES = '"card" says what the character card is. "character" means it is about one person to roleplay with, even if it has a detailed setting or side characters. "world" means it is a narrator, game master, setting or RPG in which many characters appear.';

export const LOOK_FORMAT = '"picture":{"look","own","character","name","from","canon","form","wears":[]}';
export const LOOK_RULES = `"picture" is used to find a picture that shows the right person in the right clothes. Work it out in this order:
1. "look" describes only what an artist would see right now, in one full sentence: what they are, build, face, hair, eyes, clothes, weapon and colours, true to the story. No names, feelings or actions.
2. "own" is true only for the one person the character card itself is about.
3. Decide if they are themselves an existing character from a published game, show or book. Go by their name, the card and the world of this story, never by a mere resemblance. If they are, "from" is that work's title, "name" is their usual full name there, and "character" is their exact Danbooru tag, such as "ryoumen_sukuna_(jujutsu_kaisen)". Leave all three empty for anyone made up, and for guards, monsters, animals and crowds.
4. For an existing character, compare their clothes and form in this story with that work. "canon" is true if they really have this outfit or form there, or if the story describes nothing different. Then "form" names it in the words Danbooru uses, such as "true form", and stays empty for their usual appearance. "wears" lists 3 to 6 Danbooru tags for the clothes and features that show it, such as "white_kimono" or "extra_arms".
5. If the story dresses them in something they never wear in that work, "canon" is false and "form" and "wears" stay empty. Any good picture of that same character is used then.`;

export function readLook(raw) {
    const canon = raw?.canon === true;
    const look = {
        look: text(raw?.look, LOOK_MAX), own: raw?.own === true, character: asTag(raw?.character), name: text(raw?.name, 60), from: text(raw?.from, 80),
        canon, form: canon ? text(raw?.form, 60) : '', wears: canon ? list(raw?.wears).map(asTag).filter(Boolean).slice(0, WEARS_MAX) : [],
    };
    return look.look || look.own || look.character || look.name ? look : null;
}

// People keep their picture. Only a known character who changes into another form of theirs gets a new one.
export function updateLook(raw, before) {
    const look = readLook(raw);
    if (!before) return look;
    if (!look?.from || !before.from || idOf(look.name) !== idOf(before.name) || idOf(look.form) === idOf(before.form ?? '')) return before;
    return { ...look, own: Boolean(before.own), character: look.character || before.character, name: before.name, from: before.from };
}

async function getJson(url, options = {}) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return response.ok ? response.json() : null;
}

const loads = src => new Promise(resolve => {
    const image = new Image();
    const timer = setTimeout(() => resolve(false), TIMEOUT_MS);
    const done = ok => () => {
        clearTimeout(timer);
        resolve(ok);
    };
    image.addEventListener('load', done(true));
    image.addEventListener('error', done(false));
    image.src = src;
});

function rate(post, wears) {
    const tags = new Set(post.tag_string.split(' '));
    const hits = wears.filter(tag => tags.has(tag)).length;
    let score = Math.min(3, Math.log10(Math.max(1, post.score))) + hits * WEARS_GAIN;
    for (const [tag, cost] of Object.entries(POOR)) if (tags.has(tag)) score -= cost;
    for (const [tag, gain] of Object.entries(GOOD)) if (tags.has(tag)) score += gain;
    if (post.image_width > post.image_height * 1.25) score -= 4;
    return { score, hits };
}

const BOORU = 'https://safebooru.donmai.us/';
const CHARACTER = 4;
const stemOf = tag => tag.replace(/_?\(.*$/, '');
const groupsOf = tag => [...tag.matchAll(/\(([^)]*)\)/g)].map(match => match[1]);

// The AI often knows a character under another spelling than the art site does.
async function findTag({ character, name, from }) {
    const wanted = [...words(name), ...words(from)];
    const isSame = tag => {
        const known = new Set(tagWords(tag ?? ''));
        return wanted.every(word => known.has(word));
    };
    const canCompare = words(name).length && words(from).length;
    // From exact to loose, because a short name such as "king" alone only brings up others.
    const queries = new Set([character, stemOf(character), name && from ? `${asTag(name)}_(${asTag(from)})` : '', asTag(name)].filter(Boolean));
    for (const query of queries) {
        const items = list(await getJson(`${BOORU}autocomplete.json?search[type]=tag_query&limit=20&search[query]=${encodeURIComponent(query)}`)).filter(item => item.category === CHARACTER);
        const match = items.find(item => character && [item.value, item.antecedent].includes(character))
            ?? (canCompare ? items.find(item => isSame(item.value) || isSame(item.antecedent)) : null);
        if (match) return match.value;
    }
    return '';
}

// The site gives special forms and outfits a tag of their own, such as "name_(true_form)_(work)" beside "name_(work)".
async function findForms(tag, { from, canon, form }) {
    const stem = stemOf(tag);
    const found = await getJson(`${BOORU}tags.json?limit=100&only=name&search[category]=${CHARACTER}&search[order]=count&search[hide_empty]=true&search[name_matches]=${encodeURIComponent(`${stem}*`)}`).catch(() => []);
    const names = list(found).map(item => item.name).filter(name => stemOf(name) === stem);
    const last = groupsOf(tag).at(-1);
    const isWork = last && tagWords(last).some(word => words(from).includes(word));
    const work = last && (isWork || !names.includes(stem)) ? last : '';
    const family = new Set([tag, ...names.filter(name => !work || groupsOf(name).at(-1) === work)]);
    const usual = work ? `${stem}_(${work})` : stem;
    const base = family.has(usual) ? usual : tag;
    if (!canon) return { base, family, special: '' };
    if (tag !== base) return { base, family, special: tag };
    const wanted = tagWords(form).filter(word => !VAGUE.includes(word));
    // Some forms are named in the tag itself, such as "saber_alter".
    if (wanted.length && wanted.every(word => tagWords(stem).includes(word))) return { base, family, special: base };
    const fit = name => {
        const own = tagWords(groupsOf(name).filter(group => group !== work).join(' ')).filter(word => !VAGUE.includes(word));
        return own.length ? wanted.filter(word => own.includes(word)).length / own.length : 0;
    };
    const [best] = [...family].filter(name => name !== base && fit(name) > 0).sort((a, b) => fit(b) - fit(a));
    return { base, family, special: best ?? '' };
}

// Only art that shows this character and nobody else. "fits" marks art of the form or clothes they have right now.
async function searchBooru(look) {
    const tag = await findTag(look);
    if (!tag) return [];
    const { base, family, special } = await findForms(tag, look);
    const fields = 'id,rating,score,image_width,image_height,tag_string,tag_string_artist,tag_string_character,media_asset[variants]';
    const load = async wanted => {
        const posts = list(await getJson(`${BOORU}posts.json?limit=200&only=${fields}&tags=${encodeURIComponent(`${wanted} solo`)}`))
            .filter(post => post.rating === 'g' && typeof post.tag_string === 'string')
            .map(post => ({ post, shown: String(post.tag_string_character ?? '').split(' ').filter(Boolean) }))
            .filter(({ shown }) => shown.includes(wanted));
        // A tag that comes with nearly every picture is another name for the same person, not somebody else.
        const times = new Map();
        for (const name of posts.flatMap(({ shown }) => shown)) times.set(name, (times.get(name) ?? 0) + 1);
        const isParent = name => posts.length >= 5 && times.get(name) >= posts.length * SAME_PERSON_SHARE;
        return posts.filter(({ shown }) => shown.every(name => family.has(name) || isParent(name))).map(({ post, shown }) => {
            const size = name => post.media_asset?.variants?.find(variant => variant.type === name && /^(jpg|png|webp)$/.test(variant.file_ext))?.url;
            const { score, hits } = rate(post, look.wears);
            const others = shown.filter(name => name !== base && name !== wanted && !isParent(name)).length;
            return {
                src: size('360x360'), art: size('720x720') ?? size('360x360'), artist: text(post.tag_string_artist, 80).split(' ')[0].replaceAll('_', ' '), page: `${BOORU}posts/${post.id}`,
                score: score - others * OTHER_FORM_COST, fits: wanted === special || (hits > 0 && hits * 2 >= look.wears.length),
            };
        }).filter(post => post.src && post.score > 0).sort((a, b) => b.score - a.score);
    };
    const inForm = special ? await load(special) : [];
    return inForm.length ? inForm : load(base);
}

// Many characters share a name, so the work they come from has to match as well.
async function searchAnime({ name, from }) {
    const work = words(from);
    if (!name || !work.length) return [];
    const query = 'query($name:String){Page(perPage:10){characters(search:$name){siteUrl name{full alternative} image{large} media(perPage:10){nodes{title{romaji english} synonyms}}}}}';
    const reply = await getJson('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { name } }) });
    const isWork = title => {
        const known = new Set(words(title ?? ''));
        return work.every(word => known.has(word));
    };
    return list(reply?.data?.Page?.characters)
        .filter(item => item.image?.large && [item.name.full, ...list(item.name.alternative)].some(other => other && idOf(other) === idOf(name)))
        .filter(item => list(item.media?.nodes).some(({ title, synonyms }) => [title?.romaji, title?.english, ...list(synonyms)].some(isWork)))
        .map(item => ({ src: item.image.large, art: item.image.large, artist: '', page: item.siteUrl }));
}

// The AI sometimes names a famous character for someone who only resembles them. Then the names have nothing in common.
export function isKnown(person, look) {
    const known = new Set([...words((look.character ?? '').replaceAll('_', ' ')), ...words(look.name)]);
    return Boolean(look.from) && words(person).some(word => known.has(word));
}

// A canon outfit or form needs art that shows it. For anything else, a good picture of the same character will do.
async function search(look) {
    // A site that is down only means the next step gets a try.
    let art = null;
    const drawn = () => (art ??= searchBooru(look).catch(() => []));
    const fitting = async () => (await drawn()).filter(post => post.fits);
    const official = () => searchAnime(look).catch(() => []);
    for (const step of look.canon ? [fitting, official, drawn] : [official, drawn]) {
        for (const { src, art: large, artist, page } of (await step()).slice(0, 3)) {
            if (await loads(src)) return { src, art: large, artist, page };
        }
    }
    return null;
}

const describe = look => look?.look || list(look?.tags).join(', ').replaceAll('_', ' ');
const plain = src => ({ src, art: src, artist: '', page: '' });
const choices = () => getStoryChoices(getOpenCard()).pictures;

export const readCardKind = value => (CARD_KINDS.includes(value) ? value : '');

// { chosen, seen }: what the host says this card is, and what the AI said. Both can be empty.
export const getCardKind = key => getStoryChoices(key).kind;

function kindOfCard() {
    const { chosen, seen } = getCardKind(getOpenCard());
    return chosen || seen;
}

function saveKind(key, changes) {
    Object.assign(getCardKind(key), changes);
    saveSettings();
    found.clear();
    changed('');
}

export const chooseCardKind = (key, chosen) => saveKind(key, { chosen });

// The first answer counts, so pictures do not switch back and forth when the AI changes its mind.
export function noteCardKind(kind) {
    if (kind && !getCardKind(getOpenCard()).seen) saveKind(getOpenCard(), { seen: kind });
}

// One at a time, because image APIs often refuse several requests at once.
export function paintPerson(name, look) {
    const pictures = choices();
    const work = async () => {
        const blob = await paint(`${describe(look) || name}. Character portrait of this one subject, upper body, facing the viewer, plain dark background, detailed anime illustration, no text`, 'tall');
        const src = await storePicture(blob, name);
        pictures[idOf(name)] = src;
        saveSettings();
        problem = '';
        changed(name);
        return plain(src);
    };
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
}

// Why the last painted picture failed, if it did.
export const pictureProblem = () => problem;

// Calls the listener with a lower-case name whenever that person's picture changed, or with '' when anyone's may have.
export function onPicture(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export const setPicture = (name, picture) => samples.set(idOf(name), picture);

// The host's choice: an address, '' for no picture, or null to go back to the automatic one.
export function choosePicture(name, src) {
    const pictures = choices();
    if (src === null) {
        delete pictures[idOf(name)];
        found.delete(idOf(name));
    } else {
        pictures[idOf(name)] = src;
    }
    saveSettings();
    changed(name);
}

export const chosenPictures = () => Object.entries(choices()).map(([name, src]) => ({ name, src }));

async function make(name, look, kind) {
    const { pictures, paint: { people } } = getSettings();
    const art = pictures && kind !== 'character' && isKnown(name, look) ? await search(look) : null;
    if (art) return art;
    const card = kind === 'world' ? findAvatar(name, { exact: true }) : '';
    if (card) return ofCard(card);
    if (!canPaint() || !people || !describe(look)) return null;
    try {
        return await paintPerson(name, look);
    } catch (error) {
        problem = error.message || 'The picture could not be made.';
        return null;
    }
}

const ofCard = avatar => ({ src: avatar, art: fullPicture(avatar), artist: '', page: '' });

// Returns { src, art, artist, page }, or null when the drawn figure should stay.
export async function findPicture(name, look) {
    const key = idOf(name);
    const chosen = choices()[key];
    if (chosen !== undefined) return chosen ? plain(chosen) : null;
    if (samples.has(key)) return samples.get(key);
    const kind = kindOfCard();
    if (kind !== 'world' && look?.other) {
        const card = findAvatar(name, { exact: true });
        if (card && card !== getOpenAvatar()) return ofCard(card);
    } else if (kind !== 'world') {
        // The AI may use another name for the card's character than the card does.
        const own = (look?.own && getOpenAvatar()) || findAvatar(name);
        if (own) return ofCard(own);
    }
    const known = found.get(key);
    const form = idOf(look?.form ?? '');
    if (known && (!look || known.form === form)) return known.picture;
    if (!look) return null;
    const entry = { form, picture: make(name, { look: '', character: '', name: '', from: '', canon: false, form: '', wears: [], ...look }, kind) };
    found.set(key, entry);
    entry.picture.then(result => { if (!result && found.get(key) === entry) found.delete(key); });
    return entry.picture;
}

export function showPicture(image, { art, avatar }, draw) {
    const sources = [...new Set([art, avatar].filter(Boolean))];
    const next = () => {
        const src = sources.shift();
        if (src) image.src = src;
        else {
            image.removeEventListener('error', next);
            draw();
        }
    };
    image.addEventListener('error', next);
    next();
}

// For a fighter without a picture: calls back if one that is still being painted arrives.
export function whenPainted({ name, avatar, side, kind }, callback) {
    if (avatar || side === 'party' || kind === 'player') return;
    found.get(idOf(name))?.picture.then(picture => { if (picture) callback({ avatar: picture.src, art: picture.art }); });
}

const patience = () => new Promise(resolve => setTimeout(resolve, canPaint() ? PAINT_WAIT_MS : WAIT_MS, null));

// In a fight on a card about one character, only that character looks like the card. The AI sometimes marks others too, or an NPC has a similar name.
function markCard(enemies, present) {
    if (kindOfCard() === 'world') return enemies;
    const card = getOpenAvatar();
    const isCard = [({ name }) => findAvatar(name, { exact: true }) === card, ({ picture }) => picture?.own, ({ name }) => findAvatar(name) === card];
    if (!card) return enemies;
    const owner = present.some(enemy => enemy.picture?.own) ? null : isCard.map(test => enemies.find(test)).find(Boolean);
    return enemies.map(enemy => ({ ...enemy, picture: { ...enemy.picture, own: enemy === owner, other: enemy !== owner } }));
}

// Gives every enemy a picture. A fight never waits long for them, and painted ones may arrive during it.
// "present" are the enemies who are already in the fight.
export async function withPictures(enemies, present = []) {
    return Promise.all(markCard(enemies, present).map(async enemy => {
        const picture = await Promise.race([findPicture(enemy.name, enemy.picture), patience()]);
        return picture ? { ...enemy, avatar: picture.src, art: picture.art, artist: picture.artist, artPage: picture.page } : enemy;
    }));
}
