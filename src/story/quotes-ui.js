// The quote wall on the screen: picking a line from a message, and the page with everything that was pinned.
import { button, dialog, el, icon } from '../dom.js';
import { joinParts, MAX_QUOTE, MAX_QUOTES, MAX_SPEAKER, shownLines } from './quotes.js';

export function openPin(root, { message, wall, onPin }) {
    const lines = shownLines(message.html());
    const chosen = new Set();
    // Lines that follow each other stay together.
    const parts = () => {
        const runs = [];
        [...chosen].sort((a, b) => a - b).forEach((at, index, all) => {
            if (index && all[index - 1] === at - 1) runs[runs.length - 1] += ` ${lines[at]}`;
            else runs.push(lines[at]);
        });
        return runs;
    };
    const hint = el('p', 'rr-hint');
    hint.setAttribute('role', 'status');
    const who = el('input', 'rs-edit rw-speaker');
    who.maxLength = MAX_SPEAKER;
    who.value = message.name;
    who.setAttribute('aria-label', 'Who said it');
    const pin = button('rr-button rr-primary', 'fa-thumbtack', 'Pin it', () => {
        box.close();
        onPin({ do: 'pin', id: message.id, parts: parts(), who: who.value.trim() });
    });
    function check() {
        const quote = joinParts(parts());
        const problem = wall.length >= MAX_QUOTES ? 'The wall is full. Take a quote down first, under World.'
            : quote.length > MAX_QUOTE ? `That is too long. A quote holds ${MAX_QUOTE} characters.`
                : parts().length > 6 ? 'Those lines are too far apart. Pick fewer of them.'
                    : quote && wall.some(item => item.text === quote) ? 'That one is already on the wall.' : '';
        hint.textContent = problem || 'Tap the lines you want on the wall.';
        pin.disabled = Boolean(problem) || !quote;
    }
    const pick = el('div', 'rw-pick', ...lines.map((line, at) => {
        const node = el('button', 'rw-pickline', line);
        node.type = 'button';
        node.setAttribute('aria-pressed', 'false');
        node.addEventListener('click', () => {
            if (!chosen.delete(at)) chosen.add(at);
            node.setAttribute('aria-pressed', String(chosen.has(at)));
            check();
        });
        return node;
    }));
    const box = dialog(root, 'Pin a quote', hint, pick, ...(message.player ? [] : [el('label', 'rw-said', el('span', '', 'Who said it?'), who)]), el('div', 'rs-choices', pin));
    check();
}

// The newest quote is on top.
export const drawQuotes = (quotes, { canRemove, onRemove }) => [...quotes].reverse().map(quote => el('figure', 'rw-row rw-quote',
    icon('fa-quote-left'), el('blockquote', '', quote.text),
    el('figcaption', '', el('strong', '', quote.who), el('span', 'rw-soft', `Pinned by ${quote.by}`),
        ...(canRemove(quote) ? [button('rr-icon', 'fa-trash', 'Take it down', () => onRemove(quote.n))] : []))));
