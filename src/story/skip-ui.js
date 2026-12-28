// Time skip on the screen: how much time should pass, and what each player did in between. The vote itself is shown with the other votes.
import { button, dialog, el, icon } from '../dom.js';
import { describeTime, MAX_COUNT, MAX_TOLD, UNITS } from './skip.js';

// The number and the unit, and what they add up to.
function amountFields() {
    const count = el('input', 'ro-input ro-count');
    Object.assign(count, { type: 'number', min: 1, max: MAX_COUNT, step: 1, value: 3, inputMode: 'numeric' });
    count.setAttribute('aria-label', 'How many');
    const unit = el('select', 'ro-input', ...UNITS.map(([, many]) => {
        const option = el('option', '', many);
        option.value = many;
        return option;
    }));
    unit.value = 'months';
    unit.setAttribute('aria-label', 'Days, months, years or something else');
    return { node: el('div', 'ro-amount', count, unit), count, read: () => ({ count: Number(count.value), unit: unit.value }) };
}

export function createSkipView({ parent, story, players, youId, isHost }) {
    const node = el('section', 'rs-ballot ro-skip');
    node.hidden = true;
    const wait = el('p', 'rs-vote-wait');
    let shown = '';

    const nameOf = id => players.find(player => player.id === id)?.name ?? '';
    const send = wish => story.skip(youId, wish);

    function amountForm(send, label) {
        const fields = amountFields();
        const form = el('form', 'ro-skip-form', fields.node);
        const go = button('rr-button rr-primary', 'fa-forward', label, () => {});
        go.type = 'submit';
        form.addEventListener('submit', event => {
            event.preventDefault();
            const wish = fields.read();
            if (!describeTime(wish)) {
                fields.count.focus();
                return;
            }
            send({ do: 'amount', ...wish });
        });
        form.append(go);
        return { form, focus: () => fields.count.focus() };
    }

    function open() {
        const { form, focus } = amountForm(wish => {
            box.close();
            send(wish);
        }, players.length > 1 ? 'Suggest it' : 'Skip it');
        const box = dialog(parent, 'Skip time', el('p', '', players.length > 1 ? 'Everyone writes how much time should pass, and then you vote on it. After that, each of you tells what they did in between.' : 'Write how much time should pass. After that, you tell what you did in between.'), form);
        focus();
    }

    function content({ stage, by, time, amounts, told }) {
        const canStop = stage !== 'passing' && (isHost || by === youId);
        const head = title => el('header', '', icon('fa-forward'), el('strong', '', title), ...(canStop ? [button('rr-icon', 'fa-xmark', 'Call off the time skip', () => send({ do: 'stop' }))] : []));
        if (stage === 'passing') return [head(`${time} go by...`)];
        if (stage === 'amount') {
            const mine = amounts[youId];
            if (mine) return [head('Time skip'), el('p', 'rs-vote-about', mine === 'stay' ? 'You would rather stay in the moment.' : `You suggested ${mine}.`), wait];
            return [head(`${nameOf(by)} wants to skip time. How much should pass?`), amountForm(send, 'Suggest it').form, button('rr-button', 'fa-hand', 'Stay in the moment', () => send({ do: 'stay' })), wait];
        }
        if (told.includes(youId) || story.isDead(youId)) return [head(`${time} go by.`), wait];
        const input = el('textarea', 'rs-edit');
        input.rows = 3;
        input.maxLength = MAX_TOLD;
        input.placeholder = 'Where were you, and what did you do?';
        input.setAttribute('aria-label', 'What you did in between');
        return [head(`${time} go by. What did you do in between?`), input,
            el('div', 'rs-choices', button('rr-button rr-primary', 'fa-feather', 'Tell it', () => (input.value.trim() ? send({ do: 'tell', text: input.value }) : input.focus())),
                button('rr-button', 'fa-ellipsis', 'Nothing worth telling', () => send({ do: 'tell', text: '' }))), wait];
    }

    return {
        node, open,
        // The box is only built again when your part of it changes, so nothing you typed is lost.
        update(view) {
            node.hidden = !view || view.stage === 'vote';
            if (node.hidden) {
                shown = '';
                return;
            }
            const done = view.stage === 'amount' ? Object.keys(view.amounts) : view.told;
            const left = players.filter(player => !player.away && !story.isOut(player.id) && !(view.stage === 'tell' && story.isDead(player.id)) && !done.includes(player.id) && player.id !== youId);
            wait.textContent = left.length ? `Waiting for ${left.map(player => player.name).join(', ')}.` : '';
            wait.hidden = !left.length;
            const shape = JSON.stringify([view.stage, view.time, view.by, view.amounts[youId], view.told.includes(youId), story.isDead(youId)]);
            if (shape === shown) return;
            shown = shape;
            node.replaceChildren(...content(view));
        },
    };
}
