// Phobias on the screen: the question in the waiting room and in the story, and what happens when the fear shows up.
import { button, dialog, el, icon } from '../dom.js';
import { keepFear, MAX_FEAR, savedFear } from './phobia.js';

const SHAKE_MS = 900;
const TOLD_MS = 6000;

export function askFear(root, { name, onAnswer }) {
    const input = el('input', 'ro-input');
    input.maxLength = MAX_FEAR;
    input.value = savedFear(name);
    input.placeholder = 'Spiders, deep water, being locked in...';
    input.setAttribute('aria-label', 'Your phobia');
    const answer = fear => {
        box.close();
        keepFear(name, fear);
        onAnswer(fear);
    };
    const have = button('rr-button rr-primary', 'fa-spider', 'This is my phobia', () => {});
    have.type = 'submit';
    const check = () => { have.disabled = !input.value.trim(); };
    input.addEventListener('input', check);
    const form = el('form', 'ro-form', input, el('div', 'rs-choices', have, button('rr-button', 'fa-ban', 'I have none', () => answer(''))));
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (input.value.trim()) answer(input.value.trim());
    });
    const box = dialog(root, 'Does your character have a phobia?',
        el('p', '', 'The AI may let it show up. Your screen shakes then, and you are weaker for a while. The room never shows it to anyone else, not even to the host.'), form);
    check();
    input.focus();
}

// What a seat in the waiting room shows. Others only see whether someone answered, never what.
export function fearBadge(player, { isYou, onAsk }) {
    if (isYou) return button(`rr-tier${player.answered ? '' : ' rr-tier-roll'}`, 'fa-spider', player.answered ? 'Change your phobia' : 'Any phobia?', onAsk);
    return el('span', 'rr-tier-wait', player.answered ? 'Phobia answered' : 'Has not answered about a phobia');
}

// Shakes whatever this player looks at right now, which can be a fight on top of the story.
function showFear() {
    const top = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (!top) return;
    const told = el('p', 'ro-fear', icon('fa-spider'), el('span', '', 'Your fear is here. You are weaker while it lasts. Only you see this.'));
    told.setAttribute('role', 'alert');
    top.append(told);
    setTimeout(() => told.remove(), TOLD_MS);
    const screen = [...document.querySelectorAll('body > dialog[open]')].at(-1) ?? top;
    if (screen.classList.contains('rc-calm') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    screen.classList.add('ro-shaking');
    setTimeout(() => screen.classList.remove('ro-shaking'), SHAKE_MS);
}

// The part of the story screen. Whoever had no waiting room is asked here, once.
export function createPhobia({ parent, story, youId, name }) {
    let asked = false;
    let scares = null;
    return {
        update(own) {
            if (!own) return;
            if (!own.asksFear) asked = false;
            else if (!asked && !story.state.fighting) {
                asked = true;
                askFear(parent, { name, onAnswer: fear => story.answerFear(youId, fear) });
            }
            // What happened before this screen was opened is over.
            const isNew = scares !== null && own.scares > scares;
            scares = own.scares;
            if (isNew) showFear();
        },
    };
}
