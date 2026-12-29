// The party chat shown during a fight. It is only for players and is never sent to the AI.
import { button, countLeft, el } from '../dom.js';

const MAX_MESSAGES = 200;
export const MAX_WORDS = 1000;
const TOAST_MS = 4500;

// Holds the messages. Friends' messages arrive through "add".
export function createTalk(youId) {
    const messages = [];
    const listeners = new Set();
    function add(playerId, value) {
        const text = String(value).trim().slice(0, MAX_WORDS);
        if (!text) return;
        const message = { playerId, text };
        messages.push(message);
        if (messages.length > MAX_MESSAGES) messages.shift();
        listeners.forEach(listener => listener(message));
    }
    return {
        messages,
        add,
        send: text => add(youId, text),
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

// "people" are all who can write here, when that is more than the players of the fight.
// "isRead" is for a second chat on the same messages, which only counts new ones.
export function createChat(root, { talk, players, people = players, youId }, { buttonClass, onLeave = () => {}, isRead = false }) {
    // Players can come and go, and those who left keep their name here.
    const names = new Map();
    const learnNames = () => people.forEach(player => names.set(player.id, player.name));
    learnNames();
    const colors = new Map();
    let unread = isRead ? 0 : talk.messages.filter(message => message.playerId !== youId).length;
    let timer = 0;

    const badge = el('b', 'rk-badge');
    const toggle = button(buttonClass, 'fa-comments', 'Chat', () => (panel.hidden ? open() : close()));
    toggle.classList.add('rk-toggle');
    toggle.append(badge);

    // Covers and questions hide the button above, so this one shows on top of them. See chat.css.
    const floatBadge = el('b', 'rk-badge');
    const float = button('rk-float', 'fa-comments', 'Chat', () => open());
    float.append(floatBadge);

    const list = el('div', 'rk-list');
    list.tabIndex = 0;
    list.setAttribute('role', 'log');
    list.setAttribute('aria-label', 'Party chat messages');
    const input = el('input');
    input.maxLength = MAX_WORDS;
    input.placeholder = 'Plan with your party...';
    input.autocomplete = 'off';
    input.enterKeyHint = 'send';
    input.setAttribute('aria-label', 'Party chat message');
    const send = button('rk-send', 'fa-paper-plane', 'Send', () => {});
    send.type = 'submit';
    const form = el('form', 'rk-form', input, send);
    send.before(countLeft(input));
    const panel = el('section', 'rk-chat',
        el('header', '', el('h2', '', 'Party chat'), button('rk-close', 'fa-xmark', 'Close chat', () => close())), list, form);
    panel.setAttribute('aria-label', 'Party chat');
    panel.hidden = true;
    const toast = el('p', 'rk-toast');
    toast.setAttribute('role', 'status');
    toast.hidden = true;

    function line({ playerId, text }) {
        const name = el('strong', '', `${names.get(playerId) ?? 'Player'}: `);
        name.style.color = colors.get(playerId) ?? '';
        return [name, text];
    }

    function renderList() {
        list.replaceChildren(...(talk.messages.length
            ? talk.messages.map(message => el('p', message.playerId === youId ? 'rk-mine' : '', ...line(message)))
            : [el('p', 'rk-empty', 'No messages yet.')]));
        list.scrollTop = list.scrollHeight;
    }

    function renderToggle() {
        for (const node of [badge, floatBadge]) {
            node.textContent = unread ? String(Math.min(unread, 99)) : '';
            node.hidden = !unread;
        }
        float.hidden = people.length < 2;
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
        toggle.title = unread ? `Chat, ${unread} new` : 'Chat';
    }

    function open() {
        panel.hidden = false;
        toast.hidden = true;
        unread = 0;
        root.classList.add('rk-open');
        renderToggle();
        renderList();
        // On a touch screen this would throw the keyboard over the fight.
        if (matchMedia('(pointer: fine)').matches) input.focus();
    }

    function close() {
        panel.hidden = true;
        root.classList.remove('rk-open');
        renderToggle();
        // The keys go back to what is in front, not to the fight behind it.
        const front = root.querySelector(':scope > :is(.rq-moment, .rc-cover:not([hidden]))');
        if (front) front.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
        else onLeave();
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        talk.send(input.value);
        input.value = '';
    });
    panel.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        // Otherwise Escape would also reach the fight behind it.
        event.preventDefault();
        event.stopPropagation();
        close();
    });

    const unsubscribe = talk.subscribe(message => {
        learnNames();
        float.hidden = people.length < 2;
        if (!panel.hidden) {
            renderList();
            return;
        }
        if (message.playerId === youId) return;
        unread += 1;
        renderToggle();
        toast.replaceChildren(...line(message));
        toast.hidden = false;
        clearTimeout(timer);
        timer = setTimeout(() => { toast.hidden = true; }, TOAST_MS);
    });
    root.addEventListener('close', () => {
        unsubscribe();
        clearTimeout(timer);
    });
    root.append(float, panel, toast);
    renderToggle();

    return {
        toggle,
        hasFocus: () => panel.contains(document.activeElement),
        // Gives the keys back to the fight when it needs quick reactions, unless a message is half written.
        release() { if (panel.contains(document.activeElement) && !input.value) document.activeElement.blur(); },
        paint(party) {
            party.forEach(unit => colors.set(unit.id, unit.color));
            if (!panel.hidden) renderList();
        },
    };
}
