// Ideas as short name tags. What one does only shows on hover, focus or tap, so a long list does not fill the screen.
import { dialog, el } from './dom.js';

const EDGE = 8;
let shown = null;

function hide() {
    if (!shown) return;
    const { node, note, over } = shown;
    shown = null;
    over.abort();
    note.remove();
    node.removeAttribute('aria-describedby');
    node.setAttribute('aria-expanded', 'false');
}

function place(node, note) {
    const at = node.getBoundingClientRect();
    const { width, height } = note.getBoundingClientRect();
    const below = at.bottom + EDGE;
    const top = below + height > innerHeight - EDGE ? Math.max(EDGE, at.top - EDGE - height) : below;
    const left = Math.max(EDGE, Math.min(at.left, innerWidth - EDGE - width));
    // Big screens show everything enlarged, and that counts for these two as well.
    const zoom = note.currentCSSZoom ?? 1;
    Object.assign(note.style, { top: `${top / zoom}px`, left: `${left / zoom}px` });
}

function show(node, { name, about }, isPinned) {
    if (shown?.node === node) {
        shown.isPinned ||= isPinned;
        return;
    }
    hide();
    const note = el('div', 'rr-note', el('strong', '', name), el('p', '', about));
    note.id = 'reading_room_note';
    note.setAttribute('role', 'tooltip');
    const over = new AbortController();
    shown = { node, note, over, isPinned };
    node.after(note);
    node.setAttribute('aria-describedby', note.id);
    node.setAttribute('aria-expanded', 'true');
    // Older browsers show it in the list itself.
    if (note.showPopover) {
        note.popover = 'manual';
        note.showPopover();
        place(node, note);
        document.addEventListener('scroll', hide, { capture: true, signal: over.signal });
    }
    document.addEventListener('pointerdown', event => { if (!node.contains(event.target)) hide(); }, { capture: true, signal: over.signal });
}

// Makes the button "node" tell what something does.
export function explain(node, item) {
    const isMine = () => shown?.node === node;
    node.setAttribute('aria-expanded', 'false');
    node.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(node, item, false); });
    node.addEventListener('pointerleave', () => { if (isMine() && !shown.isPinned) hide(); });
    node.addEventListener('focus', () => { if (node.matches(':focus-visible')) show(node, item, false); });
    node.addEventListener('blur', () => { if (isMine()) hide(); });
    node.addEventListener('click', () => {
        if (isMine() && shown.isPinned) hide();
        else show(node, item, true);
    });
    node.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !isMine()) return;
        // Otherwise Escape would also close the window behind it.
        event.preventDefault();
        event.stopPropagation();
        hide();
    });
    return node;
}

export const tagList = items => el('div', 'rr-tags', ...items.map(item => {
    const tag = el('button', 'rr-tag', item.name);
    tag.type = 'button';
    return explain(tag, item);
}));

export const openIdeas = (root, ideas) => dialog(root, 'Switched on by the host', el('p', 'rr-hint', 'Point at a name or tap it to see what it does.'), tagList(ideas));
