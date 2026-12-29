export function el(tag, className = '', ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
}

export function icon(name) {
    const node = el('i', `fa-solid ${name}`);
    node.setAttribute('aria-hidden', 'true');
    return node;
}

export function button(className, iconName, label, onClick) {
    const node = el('button', className, icon(iconName), el('span', '', label));
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
}

// A picture, or the first letter of the name when there is none.
export function portrait(className, name, src) {
    const node = el('div', className);
    const initial = () => node.replaceChildren(el('span', '', (name || '?').trim().charAt(0).toUpperCase()));
    if (!src) {
        initial();
        return node;
    }
    const image = el('img');
    image.alt = '';
    image.addEventListener('error', initial);
    image.src = src;
    node.append(image);
    return node;
}

// Closes a dialog and tells its listeners at once. Browsers hold back their own "close" event while the window is minimized.
// That event can still come later, so listeners must be safe to run twice.
export function closeNow(root) {
    root.close();
    root.dispatchEvent(new Event('close'));
}

// How many characters still fit, shown once a text gets close to its limit.
export function countLeft(input) {
    const node = el('span', 'rr-count');
    const update = () => {
        const left = input.maxLength - input.value.length;
        node.hidden = left > 100;
        node.textContent = left;
        node.title = `${left} characters left`;
    };
    input.addEventListener('input', update);
    input.form?.addEventListener('submit', () => setTimeout(update));
    update();
    return node;
}

// A small window on top of the screen "root".
export function dialog(root, title, ...children) {
    const box = el('dialog', 'rr-picker');
    box.append(el('div', 'rr-picker-top', el('h2', '', title), button('rr-icon', 'fa-xmark', 'Close', () => box.close())), ...children);
    box.addEventListener('close', () => box.remove());
    root.append(box);
    box.showModal();
    return box;
}
