// The Images tab: who paints, the background of the story, and the pictures of its people.
import { addBackground, getBackground, getBackgrounds, paintBackground, setBackground } from './backgrounds.js';
import { apiLines, field, select, toggle } from './controls.js';
import { button, el, portrait } from './dom.js';
import { canPaint, storePicture } from './painter.js';
import { chooseCardKind, choosePicture, chosenPictures, findPicture, getCardKind, onPicture, paintPerson, pictureProblem } from './pictures.js';
import { getSettings, getStoryChoices, saveSettings } from './settings.js';

const PAINTERS = [{ value: 'off', label: 'Nobody' }, { value: 'app', label: 'The app\'s Image Generation' }, { value: 'own', label: 'My own image API' }];
const KINDS = { character: 'One character (1 on 1)', world: 'An RPG world' };
const KIND_HINTS = {
    character: 'The character always uses the picture of this card. Nothing is looked up online.',
    world: 'Characters from games, shows and books get art found online that fits their name, their origin and what they wear.',
    '': 'The AI works this out with the first stats or the first fight.',
};

function pickFile(onFile) {
    const input = el('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,image/gif';
    input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); });
    input.click();
}

// "people" gives those who can get a picture: [{ name, picture }]. "scene" gives a first description for a background.
export function imagesTab({ cardKey, notify, signal, people = null, scene = () => '', onBackground = () => {} }) {
    const settings = getSettings();
    const { paint } = settings;
    let busy = false;

    async function run(message, action, done) {
        if (busy) return;
        busy = true;
        draw();
        notify(message);
        try {
            await action();
            notify(done);
        } catch (error) {
            notify(error.message || 'That did not work.');
        }
        busy = false;
        if (!signal.aborted) draw();
    }

    // Who paints
    const own = el('div', 'rr-details', ...apiLines(paint, saveSettings),
        el('p', 'rr-hint', 'Works with APIs that offer /images/generations, like OpenAI. The key is saved unencrypted on this device.'));
    const paintPeople = toggle('Paint people and enemies without a picture', paint.people, checked => {
        paint.people = checked;
        saveSettings();
    });
    const painter = select('Who paints new pictures', paint.use, PAINTERS, value => {
        paint.use = value;
        saveSettings();
        draw();
    });

    // Background
    const tiles = el('div', 'rr-tiles');
    const wish = el('textarea');
    wish.rows = 2;
    wish.placeholder = 'Describe the place';
    wish.value = scene();
    const used = () => {
        onBackground();
        drawTiles();
    };
    const upload = button('rr-button', 'fa-upload', 'Upload a picture', () => pickFile(file => run('Saving the background...', async () => {
        await addBackground(cardKey(), file);
        await loadTiles();
        used();
    }, 'Background changed.')));
    const brush = button('rr-button', 'fa-paintbrush', 'Paint it', () => {
        const words = wish.value.trim();
        if (!words) {
            notify('Describe the place first.');
            return;
        }
        run('Painting the background...', async () => {
            await paintBackground(cardKey(), words);
            await loadTiles();
            used();
        }, 'Background changed.');
    });
    const painting = el('div', 'rr-details', field('Paint a new one', wish), brush);

    let backgrounds = [];
    function drawTiles() {
        const { file, src } = getStoryChoices(cardKey()).background;
        const tile = (label, picture, active, choose) => {
            const node = el('button', 'rr-tile');
            node.type = 'button';
            node.title = label;
            node.setAttribute('aria-label', label);
            node.setAttribute('aria-pressed', String(active));
            if (picture) {
                const image = el('img');
                Object.assign(image, { alt: '', loading: 'lazy', src: picture });
                node.append(image);
            }
            node.addEventListener('click', () => {
                setBackground(cardKey(), choose);
                used();
            });
            return node;
        };
        const library = tile('The library', '', !file && !src, {});
        library.classList.add('rr-tile-library');
        tiles.replaceChildren(library,
            ...(src ? [tile('Your picture', src, true, { src })] : []),
            ...backgrounds.map(item => tile(item.file.replace(/\.[^.]+$/, ''), item.thumb, item.file === file, { file: item.file })));
    }
    async function loadTiles() {
        try {
            backgrounds = await getBackgrounds();
        } catch (error) {
            notify(error.message);
        }
        if (!signal.aborted) drawTiles();
    }

    // What the card is
    const kindPart = el('div', 'rr-details');
    function drawKind() {
        const { chosen, seen } = getCardKind(cardKey());
        const options = [{ value: '', label: seen ? `Let the AI decide: ${KINDS[seen]}` : 'Let the AI decide' }, ...Object.entries(KINDS).map(([value, label]) => ({ value, label }))];
        kindPart.replaceChildren(select('What this card is', chosen, options, value => {
            chooseCardKind(cardKey(), value);
            drawKind();
        }), el('p', 'rr-hint', KIND_HINTS[chosen || seen]));
    }

    // People
    const cast = el('div', 'rr-cast');
    async function drawCast() {
        if (!people) return;
        const present = people();
        const known = new Set(present.map(person => person.name.toLowerCase()));
        const everyone = [...present, ...chosenPictures().filter(item => !known.has(item.name)).map(item => ({ name: item.name, picture: null }))];
        const chosen = new Set(chosenPictures().map(item => item.name));
        const rows = await Promise.all(everyone.map(async person => {
            const { name, picture } = person;
            // One that is still being painted should not hold up the list.
            const art = await Promise.race([findPicture(name, picture), new Promise(resolve => setTimeout(resolve, 300, null))]);
            const tools = [
                button('rr-icon', 'fa-upload', `Upload a picture of ${name}`, () => pickFile(file => run('Saving the picture...', async () => choosePicture(name, await storePicture(file, name)), 'Picture changed.'))),
                ...(canPaint() ? [button('rr-icon', 'fa-paintbrush', `Paint a new picture of ${name}`, () => run(`Painting ${name}...`, () => paintPerson(name, picture), 'Picture changed.'))] : []),
                ...(art ? [button('rr-icon', 'fa-ban', `Use no picture for ${name}`, () => choosePicture(name, ''))] : []),
                ...(chosen.has(name.toLowerCase()) ? [button('rr-icon', 'fa-rotate-left', `Go back to the automatic picture of ${name}`, () => choosePicture(name, null))] : []),
            ];
            tools.forEach(tool => {
                tool.disabled = busy;
                tool.title = tool.textContent;
            });
            return el('div', 'rr-person', portrait('rr-person-face', name, art?.src), el('strong', '', name), el('div', '', ...tools));
        }));
        if (signal.aborted) return;
        const problem = pictureProblem();
        cast.replaceChildren(...(problem ? [el('p', 'rs-problem', problem)] : []),
            ...(rows.length ? rows : [el('p', 'rr-hint', 'People show up here once the story has them.')]));
    }

    function draw() {
        own.hidden = paint.use !== 'own';
        paintPeople.hidden = !canPaint();
        painting.hidden = !canPaint();
        [upload, brush].forEach(node => { node.disabled = busy; });
        drawTiles();
        drawKind();
        drawCast();
    }
    draw();
    loadTiles();
    signal.addEventListener('abort', onPicture(() => {
        drawKind();
        drawCast();
    }));

    const node = el('div', 'rr-tab-body',
        el('h3', '', 'Background'), tiles, upload, painting,
        el('h3', '', 'What this card is'), kindPart,
        ...(people ? [el('h3', '', 'People and enemies'), cast] : []),
        el('h3', '', 'Who paints new pictures'), painter, own, paintPeople,
        toggle('Look up art of known characters', settings.pictures, checked => {
            settings.pictures = checked;
            saveSettings();
        }),
        el('p', 'rr-hint', 'Only for characters from existing games, shows and books, and never for a card about one character. Their name is sent to AniList or Safebooru, and nothing is shown unless it is that exact character.'));
    return {
        node,
        draw() {
            if (!wish.value.trim()) wish.value = scene();
            draw();
        },
    };
}

export { getBackground };
