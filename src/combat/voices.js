// The voices enemies speak with in Deltarune mode: short syllables cut from real recordings.
// Where they come from is written in assets/voices-credits.txt.
import { getOpenCard } from '../host.js';
import { getStoryChoices, saveSettings } from '../settings.js';

const KEY = 'reading-room-voices';
const LETTER_MS = 34;
const PAUSE_MS = 170;
// A wait that runs over by more than this means that the browser is holding the window back.
export const STALL_MS = 250;
const LETTERS_PER_BLIP = 2;
const MAX_SHIFT = 2;
const SHEET = new URL('../../assets/voices.flac', import.meta.url);
const SLOT = 0.2;
const TAKES = 3;
const FADE = 0.012;

// The sound file holds three takes of each voice, in this order, one every 0.2 seconds.
// "male" and "female" are the places of the versions made for that gender. Without one, the voice itself already fits.
// "loose" voices jump between their takes. "rings" lets a sound fade out under the next one.
export const VOICES = {
    plain: { about: 'ordinary people', male: 18, female: 19 },
    bright: { about: 'cheerful, young or excitable', male: 20 },
    squeaky: { about: 'tiny, timid or silly' },
    soft: { about: 'gentle or sad', male: 21 },
    smooth: { about: 'charming, sly or elegant', female: 22 },
    gruff: { about: 'rough fighters and thugs', female: 23 },
    deep: { about: 'huge, calm or menacing', female: 24 },
    booming: { about: 'rulers and proud bosses', female: 25, rings: true },
    creaky: { about: 'very old', female: 26 },
    whisper: { about: 'secretive or barely there', male: 27 },
    ghostly: { about: 'spirits and dark magic', male: 28, rings: true },
    metallic: { about: 'robots, machines and full armour', female: 29 },
    crystal: { about: 'fairies, angels and magical beings', male: 30, rings: true },
    glitch: { about: 'unstable, mad or not of this world', loose: true },
    growl: { about: 'beasts and monsters' },
    gurgle: { about: 'slimes and things from the water', loose: true },
    rattle: { about: 'skeletons and the undead', loose: true },
    crowd: { about: 'many people speaking at once', loose: true },
};
export const VOICE_NAMES = Object.keys(VOICES);
export const GENDERS = ['male', 'female', 'none'];
export const placeOf = (name, gender) => VOICES[name][gender] ?? VOICE_NAMES.indexOf(name);

// Used when the AI leaves out the voice.
const BY_SHAPE = {
    human: ['plain', 'bright', 'soft', 'smooth', 'gruff'], king: ['booming', 'deep'], knight: ['metallic', 'gruff'], hood: ['ghostly', 'whisper', 'smooth'],
    beast: ['growl', 'gurgle'], undead: ['rattle', 'creaky'], outlaw: ['gruff', 'smooth', 'plain'],
};

const hash = text => [...text].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) >>> 0, 7);

function guessVoice({ kind, shape }, number) {
    if (kind === 'army' && shape === 'human') return 'crowd';
    const options = BY_SHAPE[shape] ?? BY_SHAPE.human;
    return options[number % options.length];
}

// Used when the AI leaves out the gender.
function guessGender({ about, picture }) {
    for (const words of [about ?? '', picture?.look ?? '']) {
        const female = /\b(woman|women|girl|lady|female|she|her)\b/i.test(words);
        const male = /\b(man|men|boy|gentleman|male|he|his)\b/i.test(words);
        if (female !== male) return female ? 'female' : 'male';
    }
    return '';
}

// An enemy keeps the first voice and gender it got in this story, saved as "smooth female". Its name also picks the take and moves the pitch a little,
// so two with the same voice still differ.
export function nameVoice(unit) {
    const { voices } = getStoryChoices(getOpenCard());
    const key = unit.name.toLowerCase();
    const number = hash(key);
    const saved = Object.hasOwn(voices, key) ? String(voices[key]) : '';
    let [name, gender] = saved.split(' ');
    if (!VOICE_NAMES.includes(name)) name = VOICE_NAMES.includes(unit.voice) ? unit.voice : guessVoice(unit, number);
    if (!GENDERS.includes(gender)) gender = unit.gender || guessGender(unit);
    const voice = `${name} ${gender}`.trim();
    if (voice !== saved) {
        voices[key] = voice;
        saveSettings();
    }
    return voice;
}

// Friends get the voice by name from the host, so everyone hears the same one.
export function readVoice(voice, unitName) {
    const [known, gender] = String(voice).split(' ');
    const name = VOICE_NAMES.includes(known) ? known : 'plain';
    const number = hash(unitName.toLowerCase());
    return { sound: VOICES[name], place: placeOf(name, GENDERS.includes(gender) ? gender : 'none'), take: (number >>> 4) % TAKES, shift: (number >>> 8) % (MAX_SHIFT * 2 + 1) - MAX_SHIFT };
}

export const voiceOf = unit => readVoice(nameVoice(unit), unit.name);

// Plays one syllable and returns a function that fades it out.
export function playBlip(context, sheet, { sound, place, take, shift }, at) {
    const source = context.createBufferSource();
    source.buffer = sheet;
    source.playbackRate.value = 2 ** (shift / 12);
    const level = context.createGain();
    source.connect(level).connect(context.destination);
    const part = sound.loose ? Math.floor(Math.random() * TAKES) : take;
    source.start(at, (place * TAKES + part) * SLOT, SLOT);
    return when => {
        level.gain.setValueAtTime(1, when);
        level.gain.linearRampToValueAtTime(0, when + FADE);
    };
}

export async function loadSheet(context) {
    const response = await fetch(SHEET);
    if (!response.ok) throw new Error(`The voice file did not load (${response.status})`);
    return context.decodeAudioData(await response.arrayBuffer());
}

export function createSpeaker() {
    let on = localStorage.getItem(KEY) !== 'off';
    let context = null;
    let sheet = null;
    let quiet = null;
    const fail = error => console.warn('[Reading Room] Enemy voices are not available', error);
    try {
        context = new AudioContext({ latencyHint: 'interactive' });
        loadSheet(context).then(loaded => { sheet = loaded; }).catch(error => { if (context.state !== 'closed') fail(error); });
    } catch (error) {
        fail(error);
    }
    return {
        isOn: () => on,
        turn(value) {
            on = value;
            localStorage.setItem(KEY, on ? 'on' : 'off');
        },
        blip(voice) {
            if (!on || !sheet) return;
            // Blips sent to a paused player would all sound at once later.
            if (context.state !== 'running') {
                context.resume().catch(() => {});
                return;
            }
            const now = context.currentTime;
            quiet?.(now);
            const stop = playBlip(context, sheet, voice, now);
            quiet = voice.sound.rings ? null : stop;
        },
        close: () => context?.close().catch(() => {}),
    };
}

// Says a line letter by letter. "show" gets how many letters are out, "isOver" stops it early.
export async function recite(text, { show, blip, isOver }) {
    const letters = [...text];
    let voiced = 0;
    // Time lost while the window was held back. The next letters make up for it, without sound.
    let lost = 0;
    for (let i = 0; i < letters.length; i++) {
        if (isOver()) return;
        show(letters.slice(0, i + 1).join(''));
        if (/[\p{L}\p{N}]/u.test(letters[i]) && voiced++ % LETTERS_PER_BLIP === 0 && !lost) blip();
        const breath = /[,.!?;:]/.test(letters[i]) && letters[i + 1] === ' ' ? PAUSE_MS : 0;
        const pause = LETTER_MS + breath;
        if (lost >= pause) {
            lost -= pause;
            continue;
        }
        lost = 0;
        const from = performance.now();
        await new Promise(resolve => setTimeout(resolve, pause));
        const over = performance.now() - from - pause;
        if (over > STALL_MS) lost = over;
    }
}
