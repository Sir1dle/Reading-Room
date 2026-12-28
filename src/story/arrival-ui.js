// Late arrival on the screen: whoever joins a running story is asked once how they come into it.
import { button, dialog, el } from '../dom.js';
import { MAX_ENTRANCE } from './arrival.js';

export function createEntrance({ parent, story, youId }) {
    let asked = false;
    let box = null;

    function ask() {
        const input = el('textarea', 'rs-edit ro-short');
        input.maxLength = MAX_ENTRANCE;
        input.placeholder = 'I fall through the roof, still holding the map...';
        input.setAttribute('aria-label', 'How you arrive');
        const answer = value => {
            box.close();
            story.arrive(youId, value);
        };
        box = dialog(parent, 'How do you arrive?', el('p', '', 'The story is already running, so the AI writes you an entrance with its next reply. You can say how it should go.'), input,
            el('div', 'rs-choices', button('rr-button rr-primary', 'fa-door-open', 'Arrive like this', () => (input.value.trim() ? answer(input.value) : input.focus())),
                button('rr-button', 'fa-feather', 'Let the AI decide', () => answer(''))));
        input.focus();
    }

    return {
        update(own) {
            if (!own) return;
            if (!own.asksEntrance) {
                asked = false;
                // The entrance was written without an answer.
                box?.close();
                box = null;
            } else if (!asked && !own.asksFear && !story.state.fighting) {
                asked = true;
                ask();
            }
        },
    };
}
