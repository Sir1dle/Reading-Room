// The host's options, in the waiting room and during the story: setup, images, levels, ideas and music.
import { apiLines, field, select, setting, switchList, toggle } from './controls.js';
import { button, el } from './dom.js';
import { askAI, getModels, getOpenCard, getPersona, getPresets, getRegex, setModel, setPreset, setRegex } from './host.js';
import { imagesTab } from './images.js';
import { ideasTab } from './ideas-tab.js';
import { getBooks, setBook } from './lorebooks.js';
import { onMusic, pauseMusic, playStory, playTrack, readTrack, searchPage, searchTracks, setVolume, stopMusic } from './music.js';
import { getSettings, saveSettings } from './settings.js';
import { cleanPotential, getGrowth, getWorld, refreshStoryNote, scanWorld, setGrowth } from './world.js';
import { BEYOND, levelName, MAX_LEVEL } from './combat/levels.js';

const JOBS = [
    ['story', 'Roleplay AI', 'Writes the story.'],
    ['stats', 'Stats AI', 'Updates everyone\'s stats after each reply. A small, fast model is enough.'],
    ['fight', 'Fighting AI', 'Sets up fights, runs them and judges written moves.'],
    ['world', 'World AI', 'Scans the world for levels and stats.'],
    ['music', 'Music AI', 'Finds songs and boss themes.'],
    ['summary', 'Summary AI', 'Sums up older messages and writes the end of a session, when those are on under Ideas.'],
];
const FROM = { card: 'From the card', chat: 'From this chat', persona: 'From your persona', global: 'On everywhere in the app' };

function apiFields([job, label, note]) {
    const api = getSettings().ai[job];
    const state = el('small');
    const quick = toggle('Skip thinking, for faster answers', api.quick, checked => {
        api.quick = checked;
        saveSettings();
    });
    const draw = () => {
        state.textContent = api.master ? 'Master key' : api.url && api.model ? api.model : 'Not finished';
        own.hidden = api.master;
        quick.hidden = !/deepseek/i.test(`${api.url} ${api.model}`);
    };
    const own = el('div', 'rr-details', ...apiLines(api, () => {
        saveSettings();
        draw();
    }), quick);
    const master = toggle('Use the master key', api.master, checked => {
        api.master = checked;
        result.textContent = '';
        saveSettings();
        draw();
    });
    const result = el('p', 'rr-hint');
    result.setAttribute('role', 'status');
    const test = button('rr-button', 'fa-plug', 'Test', async () => {
        test.disabled = true;
        result.textContent = 'Waiting for a reply...';
        const start = performance.now();
        try {
            const reply = await askAI(job, 'Reply with the word OK and nothing else.');
            result.textContent = reply.trim() ? `It works. It answered in ${((performance.now() - start) / 1000).toFixed(1)} seconds.` : 'It connected, but the reply was empty.';
        } catch (error) {
            result.textContent = error.message || 'It did not work.';
        }
        test.disabled = false;
    });
    test.setAttribute('aria-label', `Test the ${label}`);
    draw();
    const node = el('div', 'rr-job', el('div', 'rr-job-name', el('h4', '', label), state), el('p', 'rr-hint', note),
        el('div', 'rr-job-key', master, test), own, result);
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', label);
    return node;
}

const TYPING_MS = 1200;

function modelControl() {
    const { value, options, typed, locked } = getModels();
    const status = el('p', 'rr-hint');
    status.setAttribute('role', 'status');
    async function connect(name) {
        status.textContent = `Connecting to ${name}...`;
        const done = await setModel(name);
        if (done === null) {
            if (status.textContent.startsWith('Connecting')) status.textContent = '';
            return;
        }
        status.textContent = done ? `Connected. Your app now uses ${name}.` : `${name} is saved, but your app could not connect. Check the name, the key and the address in the app's API settings.`;
    }
    if (!typed && !locked) return el('div', '', select('AI model', value, options, connect), status);
    const input = el('input');
    input.value = value;
    input.disabled = Boolean(locked);
    input.setAttribute('aria-label', 'AI model');
    if (locked) input.title = 'Change this one in the app\'s own API settings.';
    let used = value;
    let timer = 0;
    const use = () => {
        clearTimeout(timer);
        const name = input.value.trim();
        if (!name || name === used) return;
        used = name;
        connect(name);
    };
    // The name is kept with every letter, so closing this window right after typing does not lose it.
    input.addEventListener('input', () => {
        clearTimeout(timer);
        used = '';
        setModel(input.value.trim(), { connect: false });
        timer = setTimeout(use, TYPING_MS);
    });
    input.addEventListener('change', use);
    if (!options.length) return el('div', '', input, status);
    const names = el('datalist', '', ...options.map(option => new Option(option.label, option.value)));
    names.id = 'reading_room_models';
    input.setAttribute('list', names.id);
    return el('div', '', input, names, status);
}

function setupTab({ cardKey, notify }) {
    const jobs = el('div', 'rr-jobs',
        el('p', 'rr-hint', 'The master key is the API your app is already connected to. Turn it off for any AI below to give that one its own key.'),
        ...JOBS.map(apiFields),
        el('p', 'rr-hint', 'Your own keys work with OpenAI-compatible APIs. They are saved unencrypted in your settings on this device and are never shared with the room.'));
    const settings = el('div', 'rr-settings');
    const regex = switchList({ label: 'scripts', none: 'No scripts', load: getRegex, flip: setRegex, notify });
    const books = switchList({
        label: 'lorebooks', none: 'No lorebooks', notify,
        load: async () => (await getBooks(cardKey())).map(book => ({ ...book, note: FROM[book.from] })),
        flip: (book, on) => setBook(cardKey(), book, on),
    });
    const drawSettings = () => {
        const presets = getPresets();
        settings.replaceChildren(
            setting('fa-microchip', 'Master key model', modelControl()),
            setting('fa-star', 'Preset', select('Preset', presets.value, presets.options.map(name => ({ value: name, label: name })), async name => {
                try {
                    await setPreset(name);
                } catch (error) {
                    notify(error.message || 'The preset could not be changed.');
                }
                // A preset can bring its own model and scripts.
                drawSettings();
                regex.refresh();
            })),
            setting('fa-code', 'Regex', regex.node),
            setting('fa-book-atlas', 'Lorebooks in this story', books.node));
    };
    drawSettings();
    const node = el('div', 'rr-tab-body',
        settings,
        el('h3', '', 'API keys'), jobs);
    return {
        node,
        draw() {
            drawSettings();
            regex.refresh();
            books.refresh();
        },
    };
}

function worldView(world, name) {
    const values = world.values[name] ?? {};
    return el('div', 'rr-world',
        el('strong', '', world.name), el('p', '', world.summary),
        el('ul', 'rr-stats', ...world.stats.map(stat => {
            const value = values[stat.name];
            const node = el('li', '', el('span', '', stat.name), el('b', '', value ? `${value}/10` : ''), el('small', '', stat.about));
            node.style.setProperty('--value', (value ?? 0) / 10);
            return node;
        })),
        el('ul', 'rr-scale', ...world.scale.map(({ level, who }) => el('li', '', el('b', '', `Level ${level}`), ` ${who}`))),
    );
}

function levelsTab({ getCard, notify }) {
    const settings = getSettings();
    const { name } = getPersona();
    const cardKey = () => getCard()?.key ?? getOpenCard();

    // A text box, because the hidden level is typed as "???".
    const level = el('input');
    level.type = 'text';
    level.maxLength = 3;
    level.autocomplete = 'off';
    level.placeholder = 'Set by the scan';
    level.addEventListener('change', () => {
        const typed = level.value.trim();
        const value = typed === levelName(BEYOND) ? BEYOND : Math.min(MAX_LEVEL, Math.max(0, Math.round(Number(typed)) || 0));
        setGrowth(name, { level: value, xp: 0 });
        refreshStoryNote();
        draw();
    });
    const potential = el('textarea');
    potential.rows = 4;
    potential.placeholder = 'What could your character become if they reached their peak?';
    potential.value = getGrowth(name).potential;
    potential.addEventListener('change', () => {
        setGrowth(name, { potential: cleanPotential(potential.value.trim()) });
        refreshStoryNote();
    });
    const xp = el('p', 'rr-hint');
    const world = el('div');

    let scanning = false;
    const scan = button('rr-button', 'fa-earth-europe', 'Scan the world', async () => {
        const key = cardKey();
        if (!key) {
            notify('Choose a character card first, so the AI knows which world to scan.');
            return;
        }
        scanning = true;
        draw();
        notify('The AI is reading the world...');
        try {
            await scanWorld(key);
            refreshStoryNote();
            notify('World scanned.');
        } catch (error) {
            notify(error.message || 'The world could not be scanned.');
        }
        scanning = false;
        draw();
    });

    const details = el('div', 'rr-details',
        field(`${name}'s level (1 to ${MAX_LEVEL})`, level), xp,
        field('Max potential', potential, 'The AI treats this as something to grow towards, not as what you can do now.'),
        scan, world);

    const leveling = toggle('Leveling', settings.leveling, checked => {
        settings.leveling = checked;
        saveSettings();
        refreshStoryNote();
        draw();
    });

    function draw() {
        leveling.querySelector('input').checked = settings.leveling;
        details.hidden = !settings.leveling;
        const growth = getGrowth(name);
        level.value = growth.level ? levelName(growth.level) : '';
        xp.textContent = growth.level === BEYOND ? 'You are beyond the logic of levels.'
            : growth.level === MAX_LEVEL ? 'Highest level reached.' : `${growth.xp}/100 XP to the next level. Win fights to earn more.`;
        scan.disabled = scanning;
        const found = getWorld(cardKey());
        scan.querySelector('span').textContent = scanning ? 'Scanning...' : found ? 'Scan again' : 'Scan the world';
        world.replaceChildren(found ? worldView(found, name) : el('p', 'rr-hint', 'The scan finds which stats this world runs on and where your character stands.'));
    }
    draw();

    const node = el('div', 'rr-tab-body',
        leveling,
        el('p', 'rr-hint', 'Levels decide how hard hits land, so nobody falls in one blow to someone near their level.'),
        details);
    return { node, draw };
}

function musicTab({ notify, signal }) {
    const { music } = getSettings();
    const details = el('div', 'rr-details');
    const songs = el('div', 'rr-songs');
    const results = el('div', 'rr-results');
    const status = el('div', 'rr-music-status');
    status.setAttribute('role', 'status');
    let now = { track: null, playing: false, loading: false, problem: '' };

    const playButton = track => {
        const active = (now.playing || now.loading) && now.track?.url === track.url;
        return button('rr-icon', active ? 'fa-pause' : 'fa-play', `${active ? 'Pause' : 'Play'} ${track.title}`, () => (active ? pauseMusic() : playTrack(track)));
    };

    function setSong(slot, track) {
        music[slot] = track;
        saveSettings();
        if (slot === 'story') playStory();
        drawSongs();
    }

    function songRow(slot, label, empty) {
        const track = music[slot];
        const text = el('div', '', el('h3', '', label), el('p', '', track?.title ?? empty));
        return el('div', 'rr-song', text, ...(track ? [playButton(track), button('rr-icon', 'fa-trash', `Remove the ${label.toLowerCase()} song`, () => setSong(slot, null))] : []));
    }

    function drawSongs() {
        songs.replaceChildren(
            songRow('story', 'Roleplay', 'No song yet'),
            songRow('boss', 'Boss fight', music.findBoss ? 'The AI looks up who the boss is and finds their theme' : 'You will be asked before each boss fight'),
        );
    }

    function drawStatus() {
        const { track, loading, problem } = now;
        status.hidden = !loading && !problem;
        status.replaceChildren(el('p', 'rr-hint', problem || `Loading ${track?.title ?? 'the song'}...`),
            ...(problem && track ? [button('rr-button', 'fa-rotate-right', 'Try again', () => playTrack(track))] : []));
    }

    let found = [];
    function drawResults() {
        results.replaceChildren(...found.map(track => el('div', 'rr-result', playButton(track), el('p', '', track.title),
            button('rr-button', 'fa-book-open', 'Roleplay', () => setSong('story', track)), button('rr-button', 'fa-skull', 'Boss fight', () => setSong('boss', track)))));
    }

    const input = el('input');
    input.placeholder = 'SoundCloud link or search';
    input.setAttribute('aria-label', 'SoundCloud link or search');
    const go = button('rr-icon', 'fa-magnifying-glass', 'Find', () => {});
    go.type = 'submit';
    const form = el('form', 'rr-form', input, go);
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const query = input.value.trim();
        if (!query) return;
        const isLink = /^https?:\/\/|soundcloud\.com\//i.test(query);
        go.disabled = true;
        found = [];
        results.replaceChildren(el('p', 'rr-hint', isLink ? 'Checking the link...' : 'The AI is looking for songs...'));
        let problem = '';
        try {
            found = isLink ? [await readTrack(query)] : await searchTracks(query);
            if (!found.length) problem = 'No songs found.';
        } catch (error) {
            problem = error.message || 'The search did not work.';
        }
        go.disabled = false;
        drawResults();
        if (!problem) return;
        results.append(el('p', 'rr-hint', problem));
        if (isLink) return;
        const page = el('a', '', 'Search on SoundCloud and paste a link here');
        page.href = searchPage(query);
        page.target = '_blank';
        page.rel = 'noopener noreferrer';
        results.append(page);
    });

    const volume = el('input');
    volume.type = 'range';
    volume.min = 0;
    volume.max = 100;
    volume.value = music.volume;
    volume.addEventListener('input', () => setVolume(Number(volume.value)));

    const save = (key, value) => {
        music[key] = value;
        saveSettings();
    };
    details.append(songs, status, form, results,
        toggle('Let the AI find each boss\'s theme', music.findBoss, checked => {
            save('findBoss', checked);
            drawSongs();
        }),
        toggle('Loop songs', music.loop, checked => save('loop', checked)),
        field('Volume', volume));
    details.hidden = !music.on;

    const forget = onMusic(state => {
        now = state;
        drawSongs();
        drawStatus();
        if (found.length) drawResults();
    });
    signal.addEventListener('abort', forget);

    return el('div', 'rr-tab-body',
        toggle('Music', music.on, checked => {
            save('on', checked);
            details.hidden = !checked;
            if (checked) playStory();
            else stopMusic();
            notify('');
        }),
        el('p', 'rr-hint', 'Songs from SoundCloud: one for the roleplay, one for boss fights.'),
        details);
}

// "getCard" gives the card picked for the session. "first" holds more tabs to show before these: [label, icon, { node, draw }].
// Returns the panel's content and a way to refresh it when the card changes.
export function createOptions({ first = [], ...given }) {
    const tools = { ...given, cardKey: () => given.getCard()?.key ?? getOpenCard() };
    const tabs = [...first, ['Setup', 'fa-gear', setupTab(tools)], ['Images', 'fa-image', imagesTab(tools)], ['Levels', 'fa-ranking-star', levelsTab(tools)], ['Ideas', 'fa-lightbulb', ideasTab(tools)], ['Music', 'fa-music', { node: musicTab(tools) }]];
    const buttons = tabs.map(([label, iconName, tab]) => button('rr-tab', iconName, label, () => {
        open(tab);
        tab.draw?.();
    }));
    const open = shown => tabs.forEach(([, , tab], index) => {
        tab.node.hidden = tab !== shown;
        buttons[index].setAttribute('aria-pressed', String(tab === shown));
    });
    open(tabs[0][2]);
    return { nodes: [el('div', `rr-tabs rr-tabs-${tabs.length}`, ...buttons), ...tabs.map(([, , tab]) => tab.node)], refresh: () => tabs.forEach(([, , tab]) => tab.draw?.()) };
}
