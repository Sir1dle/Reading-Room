// Small form controls shared by the host's options and the roleplay screen.
import { el, icon } from './dom.js';

export function setting(iconName, label, control) {
    return el('div', 'rr-setting', icon(iconName), el('div', '', el('h3', '', label), control));
}

export function toggle(label, checked, onChange) {
    const input = el('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    return el('label', 'rr-toggle', input, el('span', '', label));
}

export function field(label, input, note = '') {
    const node = el('label', 'rr-field', el('span', '', label), input);
    if (note) node.append(el('small', '', note));
    return node;
}

export function select(label, value, options, onChange) {
    const node = el('select');
    node.setAttribute('aria-label', label);
    if (!options.some(option => option.value === value)) node.append(new Option(value || 'None chosen', value));
    node.append(...options.map(option => new Option(option.label, option.value)));
    node.value = value;
    node.addEventListener('change', () => onChange(node.value));
    return node;
}

const LINES = [['url', 'Base URL', 'url', 'https://api.example.com/v1'], ['key', 'API key', 'password', 'Your key'], ['model', 'Model name', 'text', 'model-name']];

// The three boxes of an API. They write straight into "api".
export function apiLines(api, onChange) {
    return LINES.map(([key, name, type, placeholder]) => {
        const input = el('input');
        Object.assign(input, { type, placeholder, value: api[key], autocomplete: type === 'password' ? 'new-password' : 'off', spellcheck: false });
        input.addEventListener('input', () => {
            api[key] = input.value.trim();
            onChange();
        });
        return field(name, input);
    });
}

// A long list of switches that folds away, with a search box. "load" gives [{ name, on, note }], "flip" saves one.
export function switchList({ label, none, load, flip, notify }) {
    const count = el('span', '', 'Loading...');
    const search = el('input');
    search.type = 'search';
    search.placeholder = `Search ${label}`;
    search.setAttribute('aria-label', `Search ${label}`);
    const rows = el('div', 'rr-scripts');
    let items = [];
    let request = 0;

    const recount = () => { count.textContent = items.length ? `${items.filter(item => item.on).length} of ${items.length} on` : none; };
    function draw() {
        const query = search.value.trim().toLowerCase();
        const shown = items.filter(item => item.name.toLowerCase().includes(query));
        rows.replaceChildren(...shown.map(item => {
            const row = toggle(item.name, item.on, async on => {
                item.on = on;
                try {
                    await flip(item, on);
                } catch (error) {
                    item.on = !on;
                    notify(error.message || 'That could not be changed.');
                    draw();
                }
                recount();
            });
            if (item.note) row.append(el('small', '', item.note));
            return row;
        }));
        if (!shown.length) rows.append(el('p', 'rr-hint', items.length ? 'Nothing found.' : none));
    }
    async function refresh() {
        const mine = ++request;
        try {
            const loaded = await load();
            if (mine !== request) return;
            items = loaded;
            recount();
            draw();
        } catch {
            if (mine === request) count.textContent = 'Not available';
        }
    }
    search.addEventListener('input', draw);
    refresh();
    return { node: el('details', 'rr-regex', el('summary', '', count), el('div', '', search, rows)), refresh };
}
