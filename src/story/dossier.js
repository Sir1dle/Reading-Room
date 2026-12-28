// The character dossier: one person's full record, with their picture, on its own screen.
import { button, el, icon } from '../dom.js';
import { barMax, barShare, findPerson, SKILL_MAX } from './tracker.js';

const SVG = 'http://www.w3.org/2000/svg';
const LOW = 25;
const RECENT = 3;
const SECTIONS = [
    ['overview', 'fa-compass', 'Overview'],
    ['attributes', 'fa-chart-simple', 'Attributes'],
    ['abilities', 'fa-wand-sparkles', 'Abilities'],
    ['condition', 'fa-heart-pulse', 'Condition'],
    ['relations', 'fa-people-arrows', 'Relations'],
    ['inventory', 'fa-box-archive', 'Inventory'],
    ['chronicle', 'fa-book-open', 'Chronicle'],
];
// The AI names the stats itself, so their icons are chosen by what the name suggests.
const ICONS = [
    [/health|vital|life|blood|\bhp\b/i, 'fa-heart'], [/stamina|energy|endur|vigou?r|\bcon/i, 'fa-bolt'], [/focus|percep|sense|aware|insight/i, 'fa-eye'],
    [/mana|aether|magic|arcan|ink|spirit|curse/i, 'fa-hat-wizard'], [/resolve|will|nerve|courage|sanity|binding/i, 'fa-shield-halved'],
    [/phys|streng|might|power|body|vow/i, 'fa-hand-fist'], [/agil|dex|speed|reflex|grace/i, 'fa-feather'], [/int|mind|wis|lore|knowledge/i, 'fa-brain'],
    [/presence|charis|voice|charm|social/i, 'fa-crown'], [/luck|fate/i, 'fa-clover'],
];
const iconFor = name => ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? 'fa-star';
const signed = value => (value > 0 ? `+${value}` : String(value));

export function change(value) {
    return value ? [el('b', value > 0 ? 'rd-up' : 'rd-down', signed(value))] : [];
}

function svg(tag, attributes, ...children) {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.append(...children);
    return node;
}

function ornament(className, viewBox, ...paths) {
    const node = svg('svg', { class: className, viewBox, 'aria-hidden': 'true' }, ...paths.map(d => svg('path', { d })));
    return node;
}

const corner = place => ornament(`rd-corner rd-${place}`, '0 0 120 120',
    'M4 118V26Q4 4 26 4H118', 'M12 100V34Q12 12 34 12H100', 'M12 60C30 58 34 44 28 34C24 27 14 30 17 38C19 43 26 41 24 36', 'M60 12C58 30 44 34 34 28',
    'M28 34C44 40 52 54 50 74C40 66 30 54 28 34Z', 'M34 28C40 44 54 52 74 50C66 40 54 30 34 28Z', 'M31 31L62 62', 'M66 60L72 66L66 72L60 66Z');
const crest = () => ornament('rd-crest', '0 0 100 100',
    'M50 4L60 40L96 50L60 60L50 96L40 60L4 50L40 40Z', 'M50 20L55 45L80 50L55 55L50 80L45 55L20 50L45 45Z', 'M50 12A38 38 0 1 1 49.9 12Z', 'M24 24L36 36M76 24L64 36M24 76L36 64M76 76L64 64');
const rule = () => ornament('rd-rule', '0 0 400 16', 'M0 8H176M224 8H400', 'M200 1L207 8L200 15L193 8Z', 'M184 8L188 4L192 8L188 12ZM208 8L212 4L216 8L212 12Z');

export function vital(bar, fresh) {
    const share = barShare(bar);
    const fill = el('span', fresh && bar.change ? 'rd-fill rd-moved' : 'rd-fill');
    fill.style.setProperty('--from', `${barShare(bar, bar.value - bar.change)}%`);
    fill.style.setProperty('--to', `${share}%`);
    const track = el('div', 'rd-track', fill);
    track.setAttribute('aria-hidden', 'true');
    return el('div', `rd-vital${share <= LOW ? ' rd-low' : ''}`, icon(iconFor(bar.name)), el('span', 'rd-label', bar.name),
        el('span', 'rd-number', ...change(bar.change), el('strong', '', String(bar.value)), el('small', '', ` / ${barMax(bar)}`)), track);
}

function radar(attributes) {
    const size = attributes.length;
    const at = (index, share) => {
        const angle = Math.PI * 2 * index / size - Math.PI / 2;
        return `${(100 + Math.cos(angle) * 78 * share).toFixed(1)},${(100 + Math.sin(angle) * 78 * share).toFixed(1)}`;
    };
    const ring = share => attributes.map((_, index) => at(index, share)).join(' ');
    return svg('svg', { class: 'rd-radar', viewBox: '0 0 200 200', 'aria-hidden': 'true' },
        svg('circle', { cx: 100, cy: 100, r: 92, class: 'rd-orbit' }),
        ...[0.25, 0.5, 0.75, 1].map(share => svg('polygon', { points: ring(share), class: 'rd-ring' })),
        ...attributes.map((_, index) => svg('polyline', { points: `100,100 ${at(index, 1)}`, class: 'rd-ring' })),
        svg('polygon', { points: attributes.map((item, index) => at(index, item.value / 100)).join(' '), class: 'rd-shape' }),
        ...attributes.map((item, index) => {
            const [cx, cy] = at(index, item.value / 100).split(',');
            return svg('circle', { cx, cy, r: 2.6, class: 'rd-point' });
        }));
}

function attributeCard(item) {
    const node = el('div', 'rd-attribute', icon(iconFor(item.name)), el('strong', '', String(item.value), ...change(item.change)), el('span', 'rd-label', item.name), el('span', 'rd-line'));
    node.style.setProperty('--share', `${item.value}%`);
    return node;
}

function skillRow(skill) {
    const pips = el('span', 'rd-pips', ...Array.from({ length: SKILL_MAX }, (_, index) => el('i', index < skill.level ? 'rd-on' : '')));
    pips.setAttribute('aria-hidden', 'true');
    return el('li', 'rd-skill', el('span', '', skill.name), pips, el('strong', '', String(skill.level), ...change(skill.change)));
}

function bondCard(name, bond) {
    const mark = el('span', bond.value < 0 ? 'rd-bond-fill rd-cold' : 'rd-bond-fill');
    mark.style.width = `${Math.abs(bond.value) / 2}%`;
    const track = el('div', 'rd-bond-track', mark);
    track.setAttribute('aria-hidden', 'true');
    return el('li', 'rd-bond', el('strong', '', name), el('span', '', bond.label || 'neutral'), el('span', 'rd-number', ...change(bond.change), signed(bond.value)), track);
}

const empty = words => el('p', 'rd-empty', words);
const listOf = (className, nodes) => el('ul', className, ...nodes);

export function createDossier({ parent, artOf, canEdit, onEdit, updated }) {
    let tracker = null;
    let name = '';
    let section = 'overview';
    let editing = false;

    const box = el('dialog', 'rd-root');
    const art = el('div', 'rd-art');
    const people = el('div', 'rd-people');
    people.setAttribute('role', 'group');
    people.setAttribute('aria-label', 'Whose dossier');
    const nav = el('nav', 'rd-nav');
    nav.setAttribute('aria-label', 'Dossier sections');
    const heading = el('header', 'rd-heading');
    const content = el('div', 'rd-content');
    const page = el('div', 'rd-page', heading, content);
    const footer = el('footer', 'rd-footer');

    const links = SECTIONS.map(([id, iconName, label]) => {
        const link = button('rd-link', iconName, label, () => {
            section = id;
            editing = false;
            draw();
            page.scrollTop = 0;
        });
        link.dataset.section = id;
        return link;
    });
    nav.append(crest(), ...links);
    box.append(art, corner('tl'), corner('tr'), corner('bl'), corner('br'),
        el('div', 'rd-top', people, button('rr-icon rd-close', 'fa-xmark', 'Close the dossier', () => box.close())), nav, page, footer);
    box.addEventListener('close', () => {
        editing = false;
        box.remove();
    });

    let count = 0;
    function part(title, ...children) {
        count += 1;
        return el('section', 'rd-part', el('h3', '', el('span', 'rd-count', ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][count - 1]), title), ...children);
    }

    const attributesOf = person => person.attributes ?? [];
    const cards = person => el('div', 'rd-attributes', ...attributesOf(person).map(attributeCard));
    const vitals = (person, fresh) => el('div', 'rd-vitals', ...person.bars.map(bar => vital(bar, fresh)));
    const skills = person => (person.skills?.length ? listOf('rd-skills', person.skills.map(skillRow)) : empty('No training is known yet.'));

    function conditions(person) {
        const facts = [['fa-heart-pulse', 'Body', person.body], ['fa-face-smile', 'Mind', person.mood], ['fa-moon', 'Rest', person.rest],
            ['fa-hourglass-half', 'Effects', person.effects.length ? person.effects.join(', ') : 'None']];
        return el('div', 'rd-conditions', ...facts.filter(([, , value]) => value).map(([iconName, label, value]) => el('div', '', icon(iconName), el('span', 'rd-label', label), el('strong', '', value))));
    }

    function social(person) {
        const facts = [['fa-scale-balanced', 'Reputation', person.social?.reputation], ['fa-landmark', 'Influence', person.social?.influence], ['fa-skull', 'Notoriety', person.social?.notoriety]].filter(([, , value]) => value);
        return facts.length ? el('div', 'rd-social', ...facts.map(([iconName, label, value]) => el('div', '', icon(iconName), el('span', 'rd-label', label), el('strong', '', value)))) : empty('Nobody has formed an opinion yet.');
    }

    function chronicle(person, amount = Infinity) {
        const history = person.history ?? [];
        if (!history.length) return empty('Nothing has been written down yet.');
        return el('ol', 'rd-chronicle', ...history.slice(0, amount).map(event => el('li', '', el('small', '', [event.when, event.place].filter(Boolean).join(' · ')), el('p', '', event.what))));
    }

    // How this person feels about the players, or for a player, how the others feel about them.
    function bondsOf(person) {
        if (!person.player) return person.bonds.map(bond => bondCard(bond.to, bond));
        return tracker.people.flatMap(other => other.bonds.filter(bond => bond.to === person.name).map(bond => bondCard(other.name, bond)));
    }

    function editor(person) {
        const row = (kind, item, max) => {
            const field = el('input');
            Object.assign(field, { type: 'number', min: 0, max, value: item.value });
            return { kind, item, field, node: el('label', 'rd-edit', el('span', '', item.name), field) };
        };
        const rows = [...person.bars.map(bar => row('bar', bar, barMax(bar))), ...attributesOf(person).map(item => row('attribute', item, 100))];
        const save = button('rr-button rr-primary', 'fa-check', 'Save', () => {});
        save.type = 'submit';
        const form = el('form', 'rd-edits', ...rows.map(item => item.node), el('div', 'rd-row', save, button('rr-button', 'fa-xmark', 'Cancel', () => {
            editing = false;
            draw();
        })));
        form.addEventListener('submit', event => {
            event.preventDefault();
            editing = false;
            for (const { kind, item, field } of rows) {
                if (field.value !== '' && Number(field.value) !== item.value) onEdit(person.name, kind, item.name, Number(field.value));
            }
            draw();
        });
        return form;
    }

    const VIEWS = {
        overview: (person, fresh) => [
            ...(attributesOf(person).length ? [part('Attributes', cards(person))] : []),
            part('Vitals', vitals(person, fresh)),
            part('Condition', conditions(person)),
            el('div', 'rd-pair', part('Proficiencies', skills(person)), part('Social profile', social(person))),
            part('Recent chronicle', chronicle(person, RECENT)),
        ],
        attributes: (person, fresh) => [
            part('Attributes', attributesOf(person).length > 2 ? el('div', 'rd-measure', radar(person.attributes), cards(person)) : attributesOf(person).length ? cards(person) : empty('Attributes appear after the next reply.')),
            part('Vitals', vitals(person, fresh)),
        ],
        abilities: person => [
            part('Abilities', person.abilities?.length ? listOf('rd-abilities', person.abilities.map(item => el('li', '', el('strong', '', item.name), ...(item.cost ? [el('small', '', item.cost)] : []), el('p', '', item.about)))) : empty('No special abilities are known yet.')),
            part('Proficiencies', skills(person)),
        ],
        condition: (person, fresh) => [
            part('Condition', conditions(person)),
            part('Vitals', vitals(person, fresh)),
            part('Right now', el('dl', 'rd-facts', ...[['Doing', person.doing], ['Appearance', person.look]].filter(([, value]) => value).flatMap(([label, value]) => [el('dt', '', label), el('dd', '', value)]))),
        ],
        relations: person => {
            const bonds = bondsOf(person);
            return [
                part(person.player ? 'How others see them' : 'Bonds', bonds.length ? listOf('rd-bonds', bonds) : empty('No bonds have formed yet.')),
                part('Social profile', social(person)),
                ...(person.thought ? [part('Private thought', el('details', 'rd-thought', el('summary', '', 'Break the seal'), el('blockquote', '', person.thought)))] : []),
            ];
        },
        inventory: person => [part('Carried', person.items.length ? listOf('rd-items', person.items.map(item => el('li', '', icon('fa-gem'), item))) : empty('Their pockets are empty.'))],
        chronicle: person => [part('Chronicle', chronicle(person))],
    };

    function drawPeople() {
        people.replaceChildren(...tracker.people.map(person => {
            const picture = artOf(person);
            const face = el('span', 'rd-face', person.name.charAt(0).toUpperCase());
            if (picture?.src) face.style.backgroundImage = `url(${JSON.stringify(picture.src)})`;
            face.classList.toggle('rd-has-face', Boolean(picture?.src));
            const tab = el('button', `rd-tab${person.here ? '' : ' rd-gone'}`, face, el('span', '', person.name));
            tab.type = 'button';
            tab.setAttribute('aria-pressed', String(person.name === name));
            tab.addEventListener('click', () => {
                name = person.name;
                editing = false;
                draw();
                page.scrollTop = 0;
                people.querySelector('[aria-pressed="true"]')?.focus();
            });
            return tab;
        }));
    }

    let shownArt = null;
    function drawArt(person) {
        const picture = artOf(person);
        const key = `${person.name}|${picture?.art ?? ''}`;
        if (key === shownArt) return;
        shownArt = key;
        box.classList.toggle('rd-no-art', !picture?.art);
        if (!picture?.art) {
            art.replaceChildren(crest());
            return;
        }
        const image = el('img');
        image.alt = '';
        // Falls back to the small copy when the original is not available.
        image.addEventListener('error', () => { if (image.src !== picture.src) image.src = picture.src; }, { once: true });
        image.src = picture.art;
        art.replaceChildren(image);
        if (picture.artist && /^https:/.test(picture.page)) {
            const credit = el('a', 'rd-credit', `Art: ${picture.artist}`);
            Object.assign(credit, { href: picture.page, target: '_blank', rel: 'noopener' });
            art.append(credit);
        }
    }

    function draw(fresh = false) {
        const person = findPerson(tracker, name) ?? tracker?.people[0];
        if (!person || !box.isConnected) return;
        name = person.name;
        box.setAttribute('aria-label', `Dossier of ${person.name}`);
        drawPeople();
        drawArt(person);
        links.forEach(link => (link.dataset.section === section ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current')));

        const number = String(tracker.people.indexOf(person) + 1).padStart(3, '0');
        const about = [person.race, person.age, person.affiliation].filter(Boolean).join(' · ');
        const edit = canEdit() && !editing ? [button('rd-pen', 'fa-pen', 'Correct', () => {
            editing = true;
            draw();
        })] : [];
        heading.replaceChildren(
            el('p', 'rd-file', `Character dossier #${number}`, el('span', person.here ? 'rd-status' : 'rd-status rd-away', person.here ? 'Active record' : 'Not present'), ...edit),
            el('h2', '', person.name), ...(person.title ? [el('p', 'rd-title', person.title)] : []), ...(about ? [el('p', 'rd-about', about)] : []), rule());

        count = 0;
        content.replaceChildren(...(editing ? [part('Correct the record', editor(person))] : VIEWS[section](person, fresh)));
        content.classList.toggle('rd-enter', !fresh);

        const { place, date, time, state } = tracker.scene;
        footer.replaceChildren(...[['Last updated', updated()], ['In the story', [date, time].filter(Boolean).join(', ')], ['Current location', place], ['Narrative state', state]]
            .filter(([, value]) => value).map(([label, value]) => el('div', '', el('span', 'rd-label', label), el('strong', '', value))));
    }

    return {
        isOpen: () => box.isConnected,
        open(who, where = 'overview') {
            name = who;
            section = where;
            if (!box.isConnected) {
                parent.append(box);
                box.showModal();
            }
            draw();
        },
        // Half-typed corrections stay put while other things change.
        update(next, fresh) {
            tracker = next;
            if (!tracker) {
                if (box.isConnected) box.close();
            }
            else if (!editing) draw(fresh);
        },
    };
}
