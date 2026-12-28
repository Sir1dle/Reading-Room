import { button, el } from '../dom.js';
import { MODES } from './modes.js';

// The host chooses how this fight is played. "sourceFor" builds the fight for the chosen mode.
export function pickFight(sourceFor) {
    if (document.getElementById('reading_fight')) return;

    const root = el('dialog');
    root.id = 'reading_fight';
    root.setAttribute('aria-labelledby', 'reading_fight_title');
    const heading = el('h1', '', 'How should this fight play?');
    heading.id = 'reading_fight_title';

    const choices = MODES.map(mode => {
        const art = el('span', 'rf-art');
        art.innerHTML = mode.art;
        const node = el('button', 'rf-mode', art, el('strong', '', mode.name), el('span', '', mode.about), el('span', 'rf-suits', el('b', '', 'Best for: '), mode.suits));
        node.type = 'button';
        node.addEventListener('click', () => {
            root.remove();
            mode.open(sourceFor(mode));
        });
        return node;
    });

    root.append(heading, el('p', '', 'Pick the one that suits the scene.'), el('div', 'rf-modes', ...choices), button('rf-cancel', 'fa-xmark', 'Cancel', () => root.close()));
    root.addEventListener('keydown', event => event.stopPropagation());
    root.addEventListener('close', () => root.remove());
    document.body.append(root);
    root.showModal();
}
