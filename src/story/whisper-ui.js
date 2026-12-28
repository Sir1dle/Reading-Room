// Private whispers on the screen: a window with one conversation per friend, and a line above the message box when someone whispered to you.
import { button, dialog, el, icon } from '../dom.js';
import { same } from './record.js';
import { MAX_WHISPER } from './whisper.js';

const keyOf = name => name.trim().toLowerCase();

export function createWhisperView({ parent, story, players, youId }) {
    const node = el('div', 'rs-banner');
    node.hidden = true;
    let all = [];
    // The newest whisper of each friend that was read. What was there before this screen was opened counts as read.
    let read = null;
    let chosen = '';
    let box = null;
    let shown = '';
    let shownBar = '';
    const drafts = new Map();

    const others = () => players.filter(player => player.id !== youId);
    const playerOf = name => others().find(player => same(player.name, name));
    // Someone who left can still be read, but not answered.
    const people = () => [...others().map(({ name }) => name), ...all.map(item => item.with).filter((name, index, names) => !playerOf(name) && names.findIndex(other => same(other, name)) === index)];
    const fresh = name => all.filter(item => !item.mine && same(item.with, name) && item.n > (read?.get(keyOf(name)) ?? 0)).length;

    const tabs = el('nav', 'ro-people');
    tabs.setAttribute('aria-label', 'Whom you whisper to');
    const log = el('div', 'ro-whispers');
    log.tabIndex = 0;
    log.setAttribute('role', 'log');
    const input = el('textarea', 'rs-edit');
    input.rows = 2;
    input.maxLength = MAX_WHISPER;
    const send = button('rr-button rr-primary', 'fa-paper-plane', 'Whisper', () => {});
    send.type = 'submit';
    const form = el('form', 'ro-form', input, send);

    function submit() {
        const player = playerOf(chosen);
        if (!player || !input.value.trim()) return;
        story.whisper(youId, player.id, input.value);
        input.value = '';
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

    // Each friend has a draft of their own, so nothing goes to the wrong one.
    function choose(name) {
        drafts.set(keyOf(chosen), input.value);
        chosen = name;
        input.value = drafts.get(keyOf(name)) ?? '';
        draw();
    }

    function draw() {
        if (!box?.isConnected) return;
        const names = people();
        if (!names.some(name => same(name, chosen))) {
            if (chosen) drafts.set(keyOf(chosen), input.value);
            chosen = names[0] ?? '';
            input.value = drafts.get(keyOf(chosen)) ?? '';
        }
        const mine = all.filter(item => same(item.with, chosen));
        if (mine.length) read.set(keyOf(chosen), mine.at(-1).n);
        const shape = JSON.stringify([names.map(name => [name, fresh(name), Boolean(playerOf(name))]), chosen, mine]);
        if (shape === shown) return;
        shown = shape;
        const held = tabs.contains(document.activeElement);
        tabs.replaceChildren(...names.map(name => {
            const tab = el('button', 'rr-button', el('span', '', name), ...(fresh(name) ? [el('b', 'rg-dot')] : []));
            tab.type = 'button';
            tab.setAttribute('aria-pressed', String(same(name, chosen)));
            tab.addEventListener('click', () => choose(name));
            return tab;
        }));
        if (held) tabs.querySelector('[aria-pressed="true"]')?.focus();
        log.setAttribute('aria-label', `Whispers with ${chosen}`);
        log.replaceChildren(...(mine.length ? mine.map(item => el('p', item.mine ? 'ro-mine' : '', el('small', '', item.mine ? 'You' : item.with), item.text)) : [el('p', 'rr-hint', `Nothing whispered with ${chosen} yet.`)]));
        log.scrollTop = log.scrollHeight;
        const can = Boolean(playerOf(chosen));
        input.disabled = !can;
        send.disabled = !can;
        input.placeholder = can ? `Whisper to ${chosen}...` : `${chosen} is not here right now.`;
        input.setAttribute('aria-label', input.placeholder);
    }

    function open(name = '') {
        if (box?.isConnected || !people().length) return;
        shown = '';
        if (name) {
            drafts.set(keyOf(chosen), input.value);
            chosen = name;
            input.value = drafts.get(keyOf(name)) ?? '';
        }
        box = dialog(parent, 'Whisper', el('p', 'rr-hint', 'Only the two of you see this. The AI knows it too, so your plans can work, but it is told to never give them away.'), tabs, log, form);
        box.classList.add('ro-whisper');
        box.addEventListener('close', () => drawBar());
        draw();
        drawBar();
        if (matchMedia('(pointer: fine)').matches) input.focus();
    }

    function drawBar() {
        const from = people().filter(name => fresh(name));
        const shape = JSON.stringify(from);
        if (shape === shownBar) return;
        shownBar = shape;
        node.hidden = !from.length;
        if (from.length) node.replaceChildren(icon('fa-user-secret'), el('p', '', `${from.join(' and ')} whispered to you.`), button('rr-button rr-primary', 'fa-envelope-open', 'Read it', () => open(from[0])));
    }

    return {
        node, open: () => open(),
        // "list" is null while the idea is off, or until the host told it.
        update(list) {
            if (!list) {
                all = [];
                box?.close();
                drawBar();
                return;
            }
            all = list;
            read ??= new Map(all.map(item => [keyOf(item.with), item.n]));
            draw();
            drawBar();
        },
    };
}
