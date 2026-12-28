// Whether attack animations play. Shared by both kinds of fight.
import { button } from '../dom.js';

const KEY = 'reading-room-effects';

export function startsCalm() {
    const saved = localStorage.getItem(KEY);
    return saved ? saved === 'off' : matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const saveCalm = calm => localStorage.setItem(KEY, calm ? 'off' : 'on');

// A device with animations turned off would hide every attack animation without a word, so the first fight asks.
export function askMotion({ showCover, buttonClass, setCalm }) {
    if (localStorage.getItem(KEY) || !startsCalm()) return Promise.resolve();
    return new Promise(resolve => {
        const choose = calm => () => {
            setCalm(calm);
            resolve();
        };
        showCover('Play attack animations?', 'Your device has animations turned off. Fights look best with them, but they flash and shake. You can change this at any time with the wand button.',
            button(buttonClass, 'fa-wand-magic-sparkles', 'Turn them on', choose(false)), button(buttonClass, 'fa-ban', 'Keep them off', choose(true)));
    });
}
