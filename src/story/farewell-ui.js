// Last words and Last will on the screen: the quiet moment when a character falls for good, and the letter only its writer sees until then.
import { button, dialog, el, icon } from '../dom.js';
import { onMusic, pauseMusic, playTrack } from '../music.js';
import { MAX_LAST, MAX_WILL } from './farewell.js';

const soft = text => el('p', 'rw-soft', text);

// Stops the music and returns what brings it back.
function hush() {
    let now = null;
    onMusic(state => { now = state; })();
    if (!now?.playing && !now?.loading) return () => {};
    const { track } = now;
    pauseMusic();
    return () => playTrack(track);
}

export function openLetter(root, { text, onSave }) {
    const input = el('textarea', 'rs-edit');
    input.maxLength = MAX_WILL;
    input.value = text;
    input.placeholder = 'If you are reading this...';
    input.setAttribute('aria-label', 'Your letter');
    const save = value => {
        box.close();
        onSave(value);
    };
    const box = dialog(root, 'Your last will', el('p', '', 'Nobody else gets to see this unless your character dies. The AI does not know it either.'), input,
        el('div', 'rs-choices', button('rr-button rr-primary', 'fa-envelope', 'Seal the letter', () => save(input.value)), ...(text ? [button('rr-button', 'fa-trash', 'Tear it up', () => save(''))] : [])));
    input.focus();
}

// The World page. "onLetter" opens the letter of whoever looks at it.
export function drawFarewell({ wills, fallen }, { youName, act, onLetter }) {
    const isGone = fallen.some(({ who }) => who === youName);
    return [
        ...(wills && !isGone ? [el('section', 'rw-row', el('h3', '', el('span', '', 'Your last will')), el('p', '', 'A letter to the others. They only get to read it if your character dies.'),
            el('div', 'rw-answer', button('rr-button rr-primary', 'fa-envelope', 'Open your letter', onLetter)))] : []),
        ...[...fallen].reverse().map(({ who, how, line, letter }) => el('section', 'rw-row', el('h3', '', el('span', '', who)), el('p', '', how),
            ...(line ? [el('p', 'rw-lie', line)] : []), ...(letter ? [el('p', 'ro-letter', letter)] : []),
            ...(who === youName ? [el('div', 'rw-answer', button('rr-button', 'fa-heart-pulse', 'They are alive again', () => act({ do: 'return' })))] : []))),
        ...(fallen.length ? [] : [el('p', 'rr-hint', 'Everyone is still alive.')]),
    ];
}

export function createFarewell({ parent, story, youId, youName }) {
    let open = null;
    let answered = false;
    let seen = null;
    const waiting = [];
    const keyOf = ({ who, line }) => JSON.stringify([who, line]);

    // A dark screen with nothing else on it.
    function darken(label, mustAnswer, ...children) {
        const comeBack = hush();
        const box = el('dialog', 'ro-end', el('div', 'ro-end-body', ...children));
        box.setAttribute('aria-label', label);
        box.addEventListener('cancel', event => { if (mustAnswer) event.preventDefault(); });
        box.addEventListener('close', () => {
            if (open?.box !== box) return;
            open = null;
            box.remove();
            comeBack();
            showNext();
        });
        parent.append(box);
        box.showModal();
        open = { box, mustAnswer };
        return box;
    }

    function askLast({ how, words }) {
        const answer = wish => {
            answered = true;
            story.act(youId, wish);
            open?.box.close();
        };
        const input = el('textarea', 'ro-last');
        input.rows = 2;
        input.maxLength = MAX_LAST;
        input.placeholder = 'Their last words';
        input.setAttribute('aria-label', `The last words of ${youName}`);
        const go = button('rr-button rr-primary', 'fa-feather', words ? 'These are their last words' : 'This is the end', () => answer({ do: 'farewell', text: words ? input.value : '' }));
        darken(`${youName} falls`, true, el('h2', '', `${youName} falls.`), el('p', '', how), ...(words ? [input] : []),
            el('div', 'rs-choices', go, button('rr-button', 'fa-heart-pulse', 'No, they survive this', () => answer({ do: 'survive' }))),
            soft(words ? 'Leave it empty if they go without a word. Once they are gone, everyone sees it.' : 'Once they are gone, the others can read the letter they left.'));
        (words ? input : go).focus();
    }

    function showNext() {
        if (open || story.state.fighting || !waiting.length) return;
        const { who, how, line, letter } = waiting.shift();
        const go = button('rr-button', 'fa-book-open', 'Go on', () => open?.box.close());
        darken(`${who} is gone`, false, el('h2', '', `${who} is gone.`), el('p', '', how), ...(line ? [el('p', 'ro-line', line)] : []),
            ...(letter ? [el('h3', '', icon('fa-envelope-open'), el('span', '', `${who} left a letter`)), el('p', 'ro-letter', letter)] : []), el('div', 'rs-choices', go));
        go.focus({ preventScroll: true });
    }

    return {
        // "part" is what everyone sees, and is missing while both ideas are off.
        update(own, part) {
            if (!own) return;
            if (!own.fall) {
                answered = false;
                // The reply with the death in it was taken back.
                if (open?.mustAnswer) open.box.close();
            } else if (!open && !answered && !story.state.fighting) askLast(own.fall);
            if (!part) {
                seen = null;
                return;
            }
            // Whoever died before this screen was opened is not mourned again.
            const isFirst = seen === null;
            seen ??= new Set();
            for (const item of part.fallen) {
                if (seen.has(keyOf(item))) continue;
                seen.add(keyOf(item));
                if (!isFirst && item.who !== youName) waiting.push(item);
            }
            showNext();
        },
        close() {
            waiting.length = 0;
            open?.box.close();
        },
    };
}
