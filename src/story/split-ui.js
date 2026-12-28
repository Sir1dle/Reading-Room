// Split party on the screen: suggesting who goes where, and the scene of your own group, which takes the place of the story until everyone is back.
import { button, dialog, el, icon, portrait } from '../dom.js';
import { same } from './record.js';
import { describeGroup, has, MAX_PLACE, MAX_SAID } from './split.js';

const SENT_MS = 6000;

// "faceOf" gives the picture of a player, and "teller" the name and picture of who tells the story.
export function createSplitView({ parent, story, players, youId, isHost, faceOf, teller }) {
    const youName = () => players.find(player => player.id === youId)?.name ?? '';
    const names = who => who.map(name => (same(name, youName()) ? 'you' : name)).join(' and ');
    const act = (what, rest = {}) => story.part(youId, { do: what, ...rest });

    // For someone who came later and is in neither group.
    const bar = el('div', 'rs-banner');
    bar.hidden = true;

    const node = el('section', 'ro-split');
    node.hidden = true;
    node.setAttribute('aria-label', 'The scene of your group');
    const title = el('strong');
    const about = el('p');
    const all = button('rr-icon', 'fa-people-arrows', 'Bring everyone back together', askEnd);
    const log = el('div', 'rs-list');
    log.tabIndex = 0;
    log.setAttribute('role', 'log');
    log.setAttribute('aria-label', 'Your scene');
    const problem = el('p', 'rs-problem');
    problem.setAttribute('role', 'alert');
    const status = el('p', 'rs-status');
    status.setAttribute('role', 'status');
    const ready = button('rr-button', 'fa-circle-check', 'Ready', () => act('ready'));
    const now = button('rr-button', 'fa-feather', 'Generate now', () => act('hurry'));
    const back = button('rr-button', 'fa-people-arrows', 'Back to the others', () => act('back'));
    const input = el('textarea');
    input.rows = 2;
    input.maxLength = MAX_SAID;
    input.setAttribute('aria-label', 'Your message to your group');
    const send = button('rr-button rr-primary rs-send', 'fa-paper-plane', 'Send', () => {});
    send.type = 'submit';
    const form = el('form', 'rs-form', input, send);
    node.append(el('header', '', icon('fa-code-branch'), el('div', '', title, about), all), log, el('div', 'rs-desk', problem, el('div', 'rs-actions', status, ready, now, back), form));

    let view = null;
    let shown = '';
    let sent = null;
    let sentTimer = 0;
    const cache = new Map();

    const mine = () => view?.lines.filter(({ who }) => who && same(who, youName())).length ?? 0;

    // What was typed stays in the box until it is in the scene, because the AI may have started to write in the meantime.
    function checkSent() {
        if (!sent || mine() <= sent.count) return;
        if (input.value === sent.text) input.value = '';
        release();
    }
    function release() {
        clearTimeout(sentTimer);
        sent = null;
        input.readOnly = false;
        send.disabled = !view?.canWrite;
    }
    function submit() {
        if (!input.value.trim() || send.disabled || sent) return;
        sent = { text: input.value, count: mine() };
        input.readOnly = true;
        send.disabled = true;
        sentTimer = setTimeout(release, SENT_MS);
        act('say', { text: input.value });
        checkSent();
    }
    form.addEventListener('submit', event => {
        event.preventDefault();
        submit();
    });
    input.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !matchMedia('(pointer: fine)').matches) return;
        event.preventDefault();
        submit();
    });

    function askEnd() {
        const box = dialog(parent, 'Bring everyone back?', el('p', '', 'Both scenes end where they are now and become part of the story. Nothing that was written is lost.'), el('div', 'rs-choices',
            button('rr-button rr-primary', 'fa-people-arrows', 'Bring them back', () => {
                box.close();
                act('end');
            }), button('rr-button', 'fa-code-branch', 'Stay split up', () => box.close())));
    }

    function open() {
        const inSecond = new Set(players.filter(player => player.id !== youId).slice(0, Math.floor(players.length / 2)).map(({ id }) => id));
        const places = ['First group', 'Second group'].map(label => {
            const place = el('input', 'ro-input');
            place.maxLength = MAX_PLACE;
            place.setAttribute('aria-label', `Where the ${label.toLowerCase()} goes`);
            return place;
        });
        places[0].placeholder = 'The old mill';
        places[1].placeholder = 'The harbour';
        const people = [el('div', 'ro-people'), el('div', 'ro-people')];
        const hint = el('p', 'rs-problem');
        hint.setAttribute('role', 'alert');
        hint.hidden = true;
        function draw(focusId = '') {
            for (const [index, box] of people.entries()) {
                const members = players.filter(player => inSecond.has(player.id) === Boolean(index));
                box.replaceChildren(...members.map(player => {
                    const move = button('rr-button', index ? 'fa-arrow-up' : 'fa-arrow-down', player.id === youId ? `${player.name} (you)` : player.name, () => {
                        if (index) inSecond.delete(player.id);
                        else inSecond.add(player.id);
                        draw(player.id);
                    });
                    move.title = `Move to the ${index ? 'first' : 'second'} group`;
                    move.setAttribute('aria-label', `${player.name}: ${move.title.toLowerCase()}`);
                    move.dataset.player = player.id;
                    return move;
                }), ...(members.length ? [] : [el('p', 'rr-hint', 'Nobody yet.')]));
                if (focusId) [...box.children].find(item => item.dataset.player === focusId)?.focus();
            }
        }
        draw();
        const go = button('rr-button rr-primary', 'fa-check-to-slot', 'Suggest it', () => {
            const groups = places.map((place, index) => ({ ids: players.filter(player => inSecond.has(player.id) === Boolean(index)).map(({ id }) => id), place: place.value }));
            const empty = places.find(place => !place.value.trim());
            hint.textContent = groups.some(({ ids }) => !ids.length) ? 'Each group needs at least one player.' : empty ? 'Say where each group goes.' : '';
            hint.hidden = !hint.textContent;
            if (hint.textContent) {
                empty?.focus();
                return;
            }
            box.close();
            act('ask', { groups });
        });
        const box = dialog(parent, 'Split the party', el('p', '', 'Two groups, two places, at the same time. Nobody sees what the other group does until everyone is back. The stats catch up then as well. Press a name to move them. The group votes on it.'),
            el('h3', '', 'First group'), places[0], people[0], el('h3', '', 'Second group'), places[1], people[1], hint, el('div', 'rs-choices', go));
        box.classList.add('ro-parting');
        places[0].focus();
    }

    function lineNode(line) {
        const name = line.who || teller().name;
        const face = line.who ? faceOf(line.who) : teller().picture;
        const version = JSON.stringify([name, line.html, face.length, face.slice(-60)]);
        const known = cache.get(line.n);
        if (known?.version === version) return known.node;
        const text = el('div', 'rs-text');
        text.innerHTML = line.html;
        const made = el('article', line.who ? 'rs-message rs-player' : 'rs-message', portrait('rs-face', name, face), el('div', 'rs-body', el('header', 'rs-name', el('strong', '', name)), text));
        cache.set(line.n, { version, node: made });
        return made;
    }

    function statusText({ who, phase, isFull, back: returning, ready: done, saving }, alone) {
        if (saving) return 'Everyone comes back together.';
        if (phase === 'replying') return 'The AI is writing.';
        if (phase === 'waiting') return 'The AI writes for you in a moment.';
        if (has(returning, youName())) return 'You are ready to go back. It happens once everyone is.';
        const others = returning.length ? ` ${returning.join(' and ')} ${returning.length > 1 ? 'are' : 'is'} ready to go back.` : '';
        if (isFull) return `This scene is finished. Go back to the others.${others}`;
        const left = players.filter(player => has(who, player.name) && !player.away && !story.isOut(player.id) && !story.isDead(player.id) && !has(done, player.name));
        return `${alone || !left.length ? '' : `Waiting for ${names(left.map(({ name }) => name))}.`}${others}`.trim();
    }

    return {
        node, bar, open,
        // Whether you play in one of the groups right now.
        isApart: () => Boolean(view?.who.length),
        update(next) {
            view = next;
            const shape = JSON.stringify([view, players.map(player => [player.id, player.name, player.away, story.isOut(player.id), story.isDead(player.id), faceOf(player.name).slice(-60)]), teller().picture.slice(-60)]);
            if (shape === shown) return;
            shown = shape;
            const wasHidden = node.hidden;
            node.hidden = !view?.who.length;
            bar.hidden = !view || !node.hidden;
            if (!bar.hidden) bar.replaceChildren(icon('fa-code-branch'), el('p', '', `The party is split up: ${view.others.map(describeGroup).join(' and ')}. You can read what happened and join in once they meet again.`));
            if (node.hidden) {
                input.value = '';
                cache.clear();
                release();
                return;
            }
            const { who, place, lines, others, canWrite, isFull, saving, phase } = view;
            const playing = story.isOut(youId);
            const alone = players.filter(player => has(who, player.name) && !player.away && !story.isOut(player.id)).length < 2;
            title.textContent = place;
            about.textContent = `${who.length > 1 ? `With ${names(who.filter(name => !same(name, youName())))}` : 'On your own'}. Meanwhile, somewhere else: ${others.map(describeGroup).join(' and ')}.`;
            all.hidden = !isHost || saving;
            const atEnd = wasHidden || log.scrollHeight - log.scrollTop - log.clientHeight < 80;
            const nodes = lines.map(lineNode);
            if (phase === 'replying') nodes.push(el('p', 'rs-waiting', 'Writing...'));
            log.replaceChildren(...(nodes.length ? nodes : [el('p', 'rr-hint', 'Your scene is about to begin.')]));
            if (atEnd) log.scrollTop = log.scrollHeight;
            problem.textContent = view.problem;
            problem.hidden = !view.problem;
            status.textContent = statusText(view, alone);
            ready.hidden = !canWrite || playing;
            ready.setAttribute('aria-pressed', String(has(view.ready, youName())));
            ready.querySelector('span').textContent = alone ? 'Let the AI go on' : has(view.ready, youName()) ? 'Not ready' : 'Ready';
            now.hidden = !isHost || !canWrite || alone;
            back.disabled = saving;
            back.setAttribute('aria-pressed', String(has(view.back, youName())));
            back.querySelector('span').textContent = has(view.back, youName()) ? 'Stay a little longer' : 'Back to the others';
            form.hidden = isFull;
            checkSent();
            send.disabled = !canWrite || playing || Boolean(sent);
            input.placeholder = playing ? 'You can write now and send it once you get up from your side game.' : canWrite ? 'What do you do?' : 'You can write now and send it after the AI.';
        },
        close() { clearTimeout(sentTimer); },
    };
}
