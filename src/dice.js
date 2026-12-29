// The stat roll on the waiting room screen: the button, the dice, and what everyone got.
import { button, dialog, el } from './dom.js';
import { STATS, tierForce, TIERS, triesLeft } from './tiers.js';

const SPINS = 16;
const SPIN_MS = 60;
const SLOWER_MS = 11;

const kind = tier => `rr-tier-${tier.replace(/[+-]/, '').toLowerCase()}`;
const percent = roll => id => Math.round((tierForce(roll, id) - 1) * 100);

function statRows(roll) {
    const change = percent(roll);
    return el('ul', 'rr-roll-stats', ...STATS.map(({ id, name, about }) => {
        const amount = change(id);
        return el('li', '',
            el('strong', '', name),
            el('b', kind(roll.stats[id]), roll.stats[id]),
            el('small', '', `${amount > 0 ? '+' : ''}${amount}% ${about}`));
    }));
}

// "onAgain" is missing for the rolls of others.
function againButton(roll, onAgain, close) {
    const left = triesLeft(roll);
    if (!onAgain || !left) return [];
    return [el('p', 'rr-hint', 'A new spin replaces this one, even if it is worse.'), button('rr-button', 'fa-dice-d20', `Spin again (${left} left)`, () => {
        close();
        onAgain();
    })];
}

export function openRoll(root, player, onAgain = null) {
    const box = dialog(root, `${player.name}'s stats`, el('div', `rr-roll ${kind(player.roll.tier)}`,
        el('div', 'rr-die', el('span', '', player.roll.tier)), statRows(player.roll), ...againButton(player.roll, onAgain, () => box.close())));
}

// The result is already decided when the dice start, so closing the window early changes nothing.
export function playRoll(root, player, onAgain = null) {
    const { roll } = player;
    const face = el('span', '', '?');
    const die = el('div', 'rr-die', face);
    const result = el('div', 'rr-roll-result');
    result.setAttribute('role', 'status');
    const stage = el('div', 'rr-roll', die, result);
    const box = dialog(root, 'Rolling your stats', stage);
    let timer = 0;

    const land = () => {
        face.textContent = roll.tier;
        die.classList.remove('rr-rolling');
        stage.classList.add('rr-landed', kind(roll.tier));
        box.querySelector('h2').textContent = `${roll.tier} tier`;
        result.append(statRows(roll), ...againButton(roll, onAgain, () => box.close()), button('rr-button rr-primary', 'fa-check', 'Continue', () => box.close()));
    };
    const spin = left => {
        if (!left) return land();
        face.textContent = TIERS[Math.floor(Math.random() * TIERS.length)];
        timer = setTimeout(() => spin(left - 1), SPIN_MS + (SPINS - left) * SLOWER_MS);
    };
    box.addEventListener('close', () => clearTimeout(timer));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return land();
    die.classList.add('rr-rolling');
    spin(SPINS);
}

// What a seat shows about the roll of its player, as a list. Rolls belong to a card, so there is nothing to roll for without one.
export function rollBadge(player, { isYou, hasCard, onRoll, onShow }) {
    if (player.roll) {
        const badge = button(`rr-tier ${kind(player.roll.tier)}`, 'fa-dice-d20', `${player.roll.tier} tier`, () => onShow(player));
        badge.title = `See ${player.name}'s stats`;
        const left = isYou ? triesLeft(player.roll) : 0;
        // It opens the stats first, so a slip of the finger never throws away a good roll.
        return left ? [badge, button('rr-tier rr-tier-roll', 'fa-rotate', `Reroll (${left} left)`, () => onShow(player))] : [badge];
    }
    if (!hasCard) return [el('span', 'rr-tier-wait', 'Rolls once a card is chosen')];
    return [isYou ? button('rr-tier rr-tier-roll', 'fa-dice-d20', 'Roll your stats', onRoll) : el('span', 'rr-tier-wait', 'Has not rolled yet')];
}
