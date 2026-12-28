// The host's window with the summary: what the AI is told about older messages, to read, correct or have written again.
import { button, dialog, el } from '../dom.js';

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

export function createSummaryWindow({ parent, story }) {
    let box = null;
    let shown = '';
    const status = el('p', 'rr-hint');
    status.setAttribute('role', 'status');
    const problem = el('p', 'rs-problem');
    const retry = button('rr-button', 'fa-rotate', 'Try again', () => story.summary.retry());
    const list = el('div', 'rs-chapters');

    // A correction that is not saved yet must survive a new chapter arriving.
    const isWriting = () => [...list.querySelectorAll('textarea')].some(area => area.value !== area.defaultValue);

    function chapter(unit, open) {
        const area = el('textarea', 'rs-edit');
        area.defaultValue = unit.text;
        area.maxLength = 2400;
        area.setAttribute('aria-label', `Summary of messages ${unit.from + 1} to ${unit.to + 1}`);
        const save = button('rr-button rr-primary', 'fa-check', 'Save the correction', () => {
            if (story.summary.correct(unit, area.value)) area.defaultValue = area.value;
            draw(true);
        });
        const again = button('rr-button', 'fa-rotate', 'Write it again', () => {
            area.value = area.defaultValue;
            story.summary.writeAgain(unit);
        });
        save.disabled = true;
        area.addEventListener('input', () => { save.disabled = !area.value.trim() || area.value === area.defaultValue; });
        const node = el('details', 'rs-note', el('summary', '', `Messages ${unit.from + 1} to ${unit.to + 1}${unit.kind === 'part' ? ', told shorter' : ''}${unit.edited ? ', corrected' : ''}`),
            area, el('div', 'rs-choices', save, again));
        node.open = open;
        node.dataset.at = `${unit.kind} ${unit.to}`;
        return node;
    }

    function statusText({ units, missing, recent }) {
        if (story.summary.state.busy) return 'The AI is writing the summary...';
        const rest = `The newest ${count(recent, 'message')} are not in it yet, because the AI still reads them in the chat.`;
        if (!units.length) return `Nothing to sum up yet. ${rest}`;
        return missing ? `${count(missing, 'older message')} changed and will be summed up again. ${rest}` : rest;
    }

    function draw(force = false) {
        if (!box?.isConnected) return;
        const view = story.summary.view();
        const { state } = story.summary;
        status.textContent = statusText(view);
        problem.textContent = state.problem;
        problem.hidden = !state.problem;
        retry.hidden = !state.problem || state.busy;
        const version = JSON.stringify(view.units.map(({ ref, ...unit }) => unit));
        if ((!force && version === shown) || isWriting()) return;
        shown = version;
        const open = new Set([...list.children].filter(node => node.open).map(node => node.dataset.at));
        list.replaceChildren(...view.units.map(unit => chapter(unit, open.has(`${unit.kind} ${unit.to}`))));
    }

    return {
        open() {
            if (box?.isConnected) return;
            list.replaceChildren();
            box = dialog(parent, 'Summary', el('p', 'rr-hint', 'The AI gets this with every reply, so it remembers what no longer fits in the chat. Correct anything it got wrong.'), status, problem, retry, list);
            box.classList.add('rs-summary');
            draw(true);
        },
        update: () => draw(),
        close: () => { if (box?.isConnected) box.close(); },
    };
}
