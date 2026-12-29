// Phobias on the screen: the question in the waiting room and in the story, and what happens when the fear shows up.
import { button, dialog, el, icon } from '../dom.js';
import { FEARS, isCovered, keepFear, MAX_FEAR, randomFear, savedFear } from './phobia.js';

const SHAKE_MS = 900;
const TOLD_MS = 6000;
const SPINS = 14;
const SPIN_MS = 60;
const SLOWER_MS = 10;

// A random phobia. Its name is only on the screen while a mouse or finger is on it, or after Enter on a keyboard.
function createCover(onLand) {
    const words = el('span');
    const node = el('button', 'ro-cover', icon('fa-eye-slash'), words);
    node.type = 'button';
    let fear = '';
    let timer = 0;
    const isSpinning = () => node.classList.contains('ro-spinning');
    const show = open => {
        if (isSpinning()) return;
        node.classList.toggle('ro-open', open);
        words.textContent = open ? fear : 'Hover or hold here to see it';
    };
    const land = () => {
        node.classList.remove('ro-spinning');
        show(false);
        onLand();
    };
    const step = left => {
        if (!left) return land();
        words.textContent = FEARS[Math.floor(Math.random() * FEARS.length)];
        timer = setTimeout(() => step(left - 1), SPIN_MS + (SPINS - left) * SLOWER_MS);
    };
    node.addEventListener('pointerenter', () => show(true));
    ['pointerleave', 'pointercancel', 'blur'].forEach(name => node.addEventListener(name, () => show(false)));
    node.addEventListener('contextmenu', event => event.preventDefault());
    node.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) show(!node.classList.contains('ro-open'));
    });
    const stop = () => {
        clearTimeout(timer);
        node.classList.remove('ro-spinning');
    };
    const set = value => {
        stop();
        fear = value;
        node.hidden = !fear;
        show(false);
    };
    set('');
    return {
        node, set, stop, isSpinning,
        get fear() { return fear; },
        spin() {
            set(randomFear(fear));
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) return land();
            node.classList.add('ro-spinning');
            step(SPINS);
        },
    };
}

export function askFear(root, { name, onAnswer }) {
    const input = el('input', 'ro-input');
    input.maxLength = MAX_FEAR;
    const covered = isCovered(name);
    input.value = covered ? '' : savedFear(name);
    input.placeholder = 'Spiders, deep water, being locked in...';
    input.setAttribute('aria-label', 'Your phobia');
    const answer = (fear, hidden = false) => {
        box.close();
        keepFear(name, fear, hidden);
        onAnswer(fear);
    };
    const have = button('rr-button rr-primary', 'fa-spider', 'This is my phobia', () => {});
    have.type = 'submit';
    const check = () => { have.disabled = cover.isSpinning() || !(cover.fear || input.value.trim()); };
    const cover = createCover(() => check());
    if (covered) cover.set(savedFear(name));
    // Typing your own takes the place of a random one.
    input.addEventListener('input', () => {
        cover.set('');
        check();
    });
    const form = el('form', 'ro-form', input, cover.node, el('div', 'rs-choices', have, button('rr-button', 'fa-dice', 'Random', () => {
        input.value = '';
        cover.spin();
        check();
    }), button('rr-button', 'fa-ban', 'I have none', () => answer(''))));
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (have.disabled) return;
        if (cover.fear) answer(cover.fear, true);
        else answer(input.value.trim());
    });
    const box = dialog(root, 'Does your character have a phobia?',
        el('p', '', 'The AI may let it show up. Your screen shakes then, and you are weaker for a while. The room never shows it to anyone else, not even to the host.'), form);
    box.addEventListener('close', cover.stop);
    check();
    if (!covered) input.focus();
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
