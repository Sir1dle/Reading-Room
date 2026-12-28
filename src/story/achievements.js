// The pop-up in the corner when something is unlocked, one after another.
import { el, icon } from '../dom.js';

const SHOWN_MS = 7000;
const LEAVE_MS = 400;

export function createAchievements(root) {
    let shown = 0;
    let timer = 0;
    let box = null;
    const waiting = [];

    function next() {
        timer = 0;
        box?.remove();
        box = null;
        const item = waiting.shift();
        if (!item) return;
        box = el('div', 'rs-achievement', el('div', 'rs-achievement-icon', icon('fa-trophy')),
            el('div', '', el('small', '', 'Achievement unlocked'), el('strong', '', item.name), el('p', '', item.about)));
        box.setAttribute('role', 'status');
        // A popover stays on top of a fight or a dossier that is open.
        box.popover = 'manual';
        root.append(box);
        box.showPopover?.();
        timer = setTimeout(() => {
            box.classList.add('rs-leaving');
            timer = setTimeout(next, LEAVE_MS);
        }, SHOWN_MS);
    }

    return {
        show(all) {
            waiting.push(...all.slice(shown));
            shown = all.length;
            if (!timer) next();
        },
        close: () => clearTimeout(timer),
    };
}