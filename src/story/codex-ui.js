// The Codex screen: everyone the party came across, with what is known about them and what is still blacked out.
import { button, el, icon } from '../dom.js';
import { ENDINGS, idOf, isBroken, SOURCES, stageOf, TOPICS } from './codex.js';

const BASICS = [['race', 'Kind'], ['age', 'Age'], ['affiliation', 'Belongs to'], ['look', 'Seen wearing']];
const FRIENDLY = ['familiar', 'trusted', 'bonded'];
const HOSTILE = ['rival', 'nemesis'];
const TABS = [
    ['all', 'Everyone', () => true],
    ['friends', 'Friends', stage => FRIENDLY.includes(stage.id)],
    ['foes', 'Foes', (stage, { end }) => HOSTILE.includes(stage.id) || ['defeated', 'spared', 'won', 'slain', 'fled'].includes(end?.how)],
    ['ended', 'Ended', (stage, { end }) => Boolean(end)],
];
const RUMOUR = { open: 'Rumour', true: 'Confirmed', false: 'Not true' };

// "artOf" and "lineOf" return what is there now, and "update" is called again when more arrives.
export function createCodex({ parent, youName, artOf, lineOf, canOpen, openDossier }) {
    let book = [];
    let name = '';
    let tab = 'all';
    let shown = '';
    let shownArt = null;

    const counter = el('p', 'cx-counter');
    const tabs = el('div', 'cx-tabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Who to show');
    const people = el('nav', 'cx-people');
    people.setAttribute('aria-label', 'Everyone you met');
    const frame = el('div', 'cx-frame');
    const voice = el('div', 'cx-voice');
    const file = el('div', 'cx-file');
    file.tabIndex = 0;
    const body = el('div', 'cx-body', people, el('section', 'cx-middle', frame, voice), file);
    const box = el('dialog', 'cx-root',
        el('header', 'cx-top', el('h2', '', 'Codex'), tabs, counter, button('rr-icon cx-close', 'fa-xmark', 'Close the codex', () => box.close())), body);
    box.setAttribute('aria-label', 'Codex');

    const audio = new Audio();
    audio.preload = 'none';
    const stopVoice = () => audio.pause();
    box.addEventListener('close', () => {
        stopVoice();
        box.remove();
    });

    const bondOf = entry => entry.bonds.find(bond => idOf(bond.to) === idOf(youName));
    const stageFor = entry => stageOf(bondOf(entry)?.value ?? 0);
    const visible = () => {
        const [, , fits] = TABS.find(([id]) => id === tab);
        return book.filter(entry => fits(stageFor(entry), entry));
    };

    const part = (title, ...children) => el('section', 'cx-part', el('h4', '', title), ...children);
    function redacted(label) {
        const bar = el('span', 'cx-black');
        bar.setAttribute('role', 'img');
        bar.setAttribute('aria-label', `${label}: not known yet`);
        return bar;
    }

    function drawTabs() {
        const held = tabs.contains(document.activeElement);
        tabs.replaceChildren(...TABS.map(([id, label]) => {
            const node = el('button', 'cx-tab', el('span', '', label));
            node.type = 'button';
            node.setAttribute('aria-pressed', String(id === tab));
            node.addEventListener('click', () => {
                tab = id;
                draw(true);
            });
            return node;
        }));
        if (held) tabs.querySelector('[aria-pressed="true"]').focus();
    }

    function drawPeople(entries) {
        const held = people.contains(document.activeElement);
        const { scrollTop, scrollLeft } = people;
        const groups = Map.groupBy ? Map.groupBy(entries, entry => stageFor(entry).name) : entries.reduce((map, entry) => map.set(stageFor(entry).name, [...map.get(stageFor(entry).name) ?? [], entry]), new Map());
        people.replaceChildren(...(entries.length ? [...groups].flatMap(([stage, members]) => [el('h3', '', stage), ...members.map(entry => {
            const row = el('button', 'cx-row', el('strong', '', entry.name), el('small', entry.end ? `cx-end cx-${entry.end.how}` : 'cx-end', entry.end ? ENDINGS[entry.end.how] : entry.basics.title ?? ''));
            row.type = 'button';
            if (idOf(entry.name) === idOf(name)) row.setAttribute('aria-current', 'true');
            row.addEventListener('click', () => {
                name = entry.name;
                file.scrollTop = 0;
                draw(true);
            });
            return row;
        })]) : [el('p', 'cx-none', tab === 'all' ? 'You have not met anyone yet.' : 'Nobody here yet.')]));
        Object.assign(people, { scrollTop, scrollLeft });
        // On phones the list is a row, and the chosen one can be outside of it.
        const current = people.querySelector('[aria-current]');
        if (current && people.scrollWidth > people.clientWidth) people.scrollLeft = current.offsetLeft - people.offsetLeft - (people.clientWidth - current.offsetWidth) / 2;
        if (held) people.querySelector('[aria-current]')?.focus();
    }

    function drawArt(entry) {
        const picture = artOf(entry);
        const key = `${entry.name}|${picture?.art ?? picture?.src ?? ''}`;
        if (key === shownArt) return;
        shownArt = key;
        const initial = el('span', 'cx-initial', entry.name.charAt(0).toUpperCase());
        if (!picture?.src) {
            frame.replaceChildren(initial);
            return;
        }
        const image = el('img');
        image.alt = `Picture of ${entry.name}`;
        image.addEventListener('error', () => {
            if (image.src === picture.src) frame.replaceChildren(initial);
            else image.src = picture.src;
        });
        image.src = picture.art || picture.src;
        frame.replaceChildren(image);
        if (picture.artist && /^https:/.test(picture.page)) {
            const credit = el('a', 'cx-credit', `Art: ${picture.artist}`);
            Object.assign(credit, { href: picture.page, target: '_blank', rel: 'noopener' });
            frame.append(credit);
        }
    }

    function drawVoice(entry) {
        const line = lineOf(entry);
        stopVoice();
        if (!line?.text) {
            voice.replaceChildren();
            return;
        }
        const nodes = [el('blockquote', '', line.text)];
        if (line.clip) {
            const play = button('cx-play', 'fa-play', 'Play voice archive', () => {
                if (!audio.paused) {
                    stopVoice();
                    return;
                }
                if (audio.src !== line.clip) audio.src = line.clip;
                audio.currentTime = 0;
                audio.play().catch(error => { if (error.name !== 'AbortError') label('The recording could not be played', 'fa-triangle-exclamation'); });
            });
            const label = (words, symbol) => play.replaceChildren(icon(symbol), el('span', '', words));
            audio.onplaying = () => label('Stop', 'fa-stop');
            audio.onpause = () => label('Play voice archive', 'fa-play');
            nodes.unshift(play);
        }
        if (/^https:/.test(line.page)) {
            const source = el('a', 'cx-source', `From ${new URL(line.page).hostname}`);
            Object.assign(source, { href: line.page, target: '_blank', rel: 'noopener' });
            nodes.push(source);
        }
        voice.replaceChildren(...nodes);
    }

    function bondPart(entry) {
        const bond = bondOf(entry);
        const stage = stageFor(entry);
        const track = el('div', 'cx-track', el('span', bond?.value < 0 ? 'cx-fill cx-cold' : 'cx-fill'));
        track.firstChild.style.width = `${Math.abs(bond?.value ?? 0) / 2}%`;
        const others = entry.bonds.filter(item => item !== bond);
        return part('Bond with you', el('p', 'cx-stage', el('strong', '', stage.name), ...(bond?.label ? [el('span', '', bond.label)] : [])), track,
            ...(bond && isBroken(bond) ? [el('p', 'cx-broken', 'They trusted you once. They do not open up to you anymore.')] : []),
            ...(others.length ? [el('ul', 'cx-others', ...others.map(item => el('li', '', `${item.to}: ${stageOf(item.value).name}`)))] : []));
    }

    function endPart({ end }) {
        const where = [end.place, end.when].filter(Boolean).join(', ');
        return part('How it ended', el('p', `cx-result cx-${end.how}`, ENDINGS[end.how]), ...(where ? [el('p', 'cx-where', where)] : []), ...(end.about ? [el('p', '', end.about)] : []));
    }

    function topic([id, label], entry) {
        const facts = entry.facts.filter(fact => fact.topic === id);
        return [el('dt', '', label), el('dd', '', ...(facts.length ? facts.map(fact => el('p', id === 'weakness' ? 'cx-weak' : '', fact.about, ' ', el('small', '', SOURCES[fact.by]))) : [redacted(label)]))];
    }

    function drawFile(entry) {
        const view = entry.views[Object.keys(entry.views).find(to => idOf(to) === idOf(youName))];
        const met = [entry.first?.place && `First met: ${entry.first.place}`, `Encounters: ${entry.met}`].filter(Boolean).join(' / ');
        file.replaceChildren(
            el('header', 'cx-name', el('h3', '', entry.name), ...(entry.basics.title ? [el('p', '', entry.basics.title)] : []), el('small', '', met)),
            ...(entry.end ? [endPart(entry)] : []),
            bondPart(entry),
            ...(view ? [part('Their view of you', el('blockquote', '', view))] : []),
            ...(entry.thought ? [part('What they really think', el('blockquote', '', entry.thought))] : []),
            part('Basics', el('dl', '', ...BASICS.flatMap(([key, label]) => [el('dt', '', label), el('dd', '', entry.basics[key] || redacted(label))]))),
            part('What you know', el('dl', '', ...TOPICS.flatMap(row => topic(row, entry))), el('p', 'cx-hint', 'Get closer to them, or find things out, to fill in the rest.')),
            ...(entry.hasSecret || entry.secret ? [part('Deepest secret', entry.secret ? el('p', 'cx-secret', entry.secret) : redacted('Deepest secret'))] : []),
            ...(entry.rumours.length ? [part('Heard from others', el('ul', 'cx-rumours', ...entry.rumours.map(({ about, is }) => el('li', `cx-is-${is}`, el('small', '', RUMOUR[is]), el('span', '', about)))))] : []),
            ...(canOpen(entry.name) ? [button('cx-dossier', 'fa-address-card', 'Open the dossier', () => openDossier(entry.name))] : []));
    }

    function draw(force = false) {
        if (!box.isConnected) return;
        const entries = visible();
        const entry = entries.find(item => idOf(item.name) === idOf(name)) ?? entries[0];
        if (entry) drawArt(entry);
        const version = JSON.stringify([book, tab, entry?.name, entry && lineOf(entry), entry && canOpen(entry.name)]);
        if (!force && version === shown) return;
        shown = version;
        name = entry?.name ?? '';
        counter.textContent = `${book.length} met`;
        body.classList.toggle('cx-empty', !entry);
        drawTabs();
        drawPeople(entries);
        if (!entry) {
            shownArt = null;
            [frame, voice, file].forEach(node => node.replaceChildren());
            stopVoice();
            return;
        }
        drawVoice(entry);
        const { scrollTop } = file;
        drawFile(entry);
        file.scrollTop = scrollTop;
    }

    return {
        open() {
            if (box.isConnected) return;
            parent.append(box);
            box.showModal();
            draw(true);
        },
        // Null closes the book, because the idea or the stats were turned off.
        update(next) {
            book = next ?? [];
            if (!next && box.isConnected) box.close();
            draw();
        },
        close: () => { if (box.isConnected) box.close(); },
    };
}
