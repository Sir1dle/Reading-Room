// The World pages about the players themselves, see self.js.
import { button, el } from '../dom.js';
import { corruptStage, MAX_OATH, mayStillSwear, oathText, scarText, trustName } from './self.js';
import { EVOLVES_AT } from './signature.js';

export const SELF_PAGES = {
    awakenings: ['fa-bolt', 'Awakenings', 'Nothing woke up in anyone yet. It takes a huge moment.'],
    scars: ['fa-bandage', 'Scars', 'Nobody carries a scar yet. They come from defeats.'],
    corruption: ['fa-hand-sparkles', 'Forbidden power', 'Nobody was offered forbidden power yet.'],
    oaths: ['fa-hand', 'Oaths', ''],
    keepsakes: ['fa-ribbon', 'Keepsakes', 'Nobody carries a keepsake yet. Hold on to something that means a lot to you.'],
    breaking: ['fa-heart-crack', 'Breaking point', 'Everyone is holding up.'],
    trust: ['fa-handshake', 'Trust', 'You do not know yet how far you can rely on each other.'],
    signature: ['fa-burst', 'Signature moves', 'Nobody used a move in a fight yet. Keep using the same one and it evolves.'],
};

function meter(value, label, isGood) {
    const fill = el('span');
    fill.style.width = `${value}%`;
    const node = el('div', `rw-jury rw-meter${isGood ? ' rw-freeing' : ''}`, fill);
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', label);
    return node;
}
const soft = text => el('p', 'rw-soft', text);
const heading = text => el('h3', '', el('span', '', text));
const newest = items => [...items].reverse();

export function drawSelf({ youName, act }) {
    // Kept between drawings, so nothing typed is lost when the story moves on.
    const vow = el('input');
    vow.type = 'text';
    vow.maxLength = MAX_OATH;
    vow.placeholder = 'I never kill';
    vow.setAttribute('aria-label', 'What you swear');
    const form = el('form', 'rw-swear', vow, button('rr-button rr-primary', 'fa-hand', 'Swear it', () => {}));
    form.querySelector('button').type = 'submit';
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (!vow.value.trim()) return;
        act({ do: 'swear', text: vow.value.trim() });
        vow.value = '';
    });

    return {
        awakenings: items => newest(items).map(({ who, what, from, to }) => el('section', 'rw-row', heading(who), el('strong', '', `${from} to ${to}`), el('p', '', what))),
        scars: items => newest(items).map(({ who, mark, why }) => {
            const [down, up] = scarText(mark);
            return el('section', 'rw-row', heading(mark), el('p', '', `${who}. ${why}`), el('p', '', up), el('p', 'rw-bad', down));
        }),
        corruption: ({ offer, people }) => [
            ...(offer ? [el('section', 'rw-row', heading(`${offer.who} is offered ${offer.name}`), el('p', '', `It comes from ${offer.from}. ${offer.price}`),
                ...(offer.who === youName ? [
                    el('p', '', 'It makes you hit harder, and more so the longer you have it. In return the AI slowly gets a say in what you do.'),
                    el('div', 'rw-answer', button('rr-button rr-primary', 'fa-hand-sparkles', 'Take the power', () => act({ do: 'accept' })), button('rr-button', 'fa-xmark', 'Refuse', () => act({ do: 'refuse' }))),
                ] : [soft(`Only ${offer.who} can answer.`)]))] : []),
            ...people.map(({ who, name, from, price, level }) => el('section', 'rw-row', heading(name), el('p', '', `${who} got it from ${from}. ${price}`), meter(level, `It has a hold of ${level} of 100 on ${who}`), el('strong', level >= 50 ? 'rw-bad' : '', corruptStage(level)))),
        ],
        oaths: items => [
            ...(mayStillSwear(items ?? [], youName) ? [el('section', 'rw-row', heading('Swear an oath'), el('p', '', 'You hit harder for as long as you keep it, and more so when it is hard to keep. Break it and you pay for the next 12 replies. You can keep one at a time.'), form)] : []),
            ...newest(items ?? []).map(oath => el('section', `rw-row${oath.end && !oath.left ? ' rw-over' : ''}`, el('p', 'rw-lie', oath.vow), el('p', '', `${oath.who}. ${oath.what}`), el('strong', oath.end === 'broken' ? 'rw-bad' : '', oathText(oath)))),
        ],
        keepsakes: items => newest(items).map(({ who, item, memory, used }) => el('section', `rw-row${used ? ' rw-over' : ''}`, heading(item), el('p', '', memory), soft(used ? `It is gone. ${who} carried it.` : `${who} carries it.`))),
        breaking: people => [...people].sort((a, b) => b.strain - a.strain).map(({ who, strain, why, snapped }) => el('section', 'rw-row', heading(who), meter(strain, `${who} carries ${strain} of 100`),
            el('strong', snapped || strain >= 60 ? 'rw-bad' : '', snapped ? 'Snapped, and not in control' : strain >= 60 ? 'Close to breaking' : 'Holding up'), ...(why ? [soft(why)] : []))),
        trust: pairs => [...pairs].sort((a, b) => b.value - a.value).map(({ a, b, value, why }) => el('section', 'rw-row', heading(`${a} and ${b}`), meter(value, `Trust between ${a} and ${b} is ${value} of 100`, value >= 40), el('strong', value < 20 ? 'rw-bad' : '', trustName(value)), ...(why ? [soft(why)] : []))),
        signature: moves => [...moves].sort((a, b) => b.stage - a.stage || b.uses - a.uses).map(({ who, name, note, from, uses, stage }) => {
            const next = EVOLVES_AT[stage];
            return el('section', 'rw-row', heading(name), el('p', '', stage ? `${who}'s signature move. It grew out of ${from}. ${note}` : `${who}. ${note}`),
                ...(next ? [meter(Math.min(100, Math.round(uses / next * 100)), `Used ${uses} of ${next} times`, true)] : []),
                soft(next ? `Used ${uses} of ${next} times. Then it evolves${stage ? ' once more' : ''}.` : `Used ${uses} times. This is its final form.`));
        }),
    };
}
