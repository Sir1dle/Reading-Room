// What the host uses to let friends in, in the waiting room and during the roleplay.
import { button, dialog, el, portrait } from './dom.js';
import { MAX_SEATS } from './room.js';

// Returns what to tell the player.
export async function copyCode(room) {
    try {
        await navigator.clipboard.writeText(room.state.code);
        return 'Room code copied.';
    } catch {
        return `Room code: ${room.state.code}`;
    }
}

export function askKick(root, room, player) {
    const box = dialog(root, `Remove ${player.name}?`,
        el('p', '', 'They leave the room right away. Lock the room if they should not ask to come back.'),
        button('rr-button rr-primary', 'fa-user-xmark', 'Remove', () => {
            box.close();
            room.kick(player.id);
        }));
}

// Opens the room to others. "manage" adds the lock and the list of friends, for screens that do not show them already.
export function openInvite(root, room, { manage = false } = {}) {
    const doorText = el('p', 'rr-hint');
    doorText.setAttribute('role', 'status');
    const copy = button('rr-button rr-primary', 'fa-copy', 'Copy the code', async () => {
        copy.querySelector('span').textContent = await copyCode(room);
    });
    const lock = button('rr-button', 'fa-lock-open', 'Lock room', () => room.setLocked(!room.state.locked));
    lock.hidden = !manage;
    const friends = el('div', 'rr-friends');
    const box = dialog(root, 'Invite a friend',
        friends,
        el('p', 'rr-big-code', room.state.code),
        copy, lock, doorText,
        el('p', 'rr-hint', 'Your friend needs this extension too. They choose "Join a friend\'s room" and enter the code, and you decide whether to let them in.'),
        el('p', 'rr-hint', 'Players connect directly when possible, so people in the room could find out each other\'s IP address. Only invite people you trust.'));

    let failed = '';
    let shown = '';
    const draw = ({ door, locked, players }) => {
        doorText.textContent = failed || (door === 'open' ? 'The room is open. Keep it open until your friend is in.' : 'Opening the room...');
        lock.querySelector('span').textContent = locked ? 'Unlock room' : 'Lock room';
        lock.querySelector('i').className = `fa-solid ${locked ? 'fa-lock' : 'fa-lock-open'}`;
        const others = manage ? players.filter(player => !player.host) : [];
        const shape = JSON.stringify(others.map(player => [player.id, player.away]));
        if (shape === shown) return;
        shown = shape;
        friends.replaceChildren(...others.map(player => el('div', 'rr-request', portrait('rr-join-face', player.name, player.avatar),
            el('p', '', el('strong', '', player.name), player.away ? ' is reconnecting.' : ' is here.'),
            button('rr-button', 'fa-user-xmark', 'Remove', () => askKick(root, room, player)))));
    };
    box.addEventListener('close', room.subscribe(draw));
    room.invite().catch(error => {
        failed = error.message || 'The room could not be opened.';
        draw(room.state);
    });
}

export function requestRows(room) {
    const full = room.state.players.length >= MAX_SEATS;
    return room.state.requests.map(request => {
        const welcome = button('rr-button rr-primary', 'fa-check', 'Let in', () => room.answer(request.id, true));
        welcome.disabled = full;
        return el('div', 'rr-request', portrait('rr-join-face', request.name, request.avatar),
            el('p', '', el('strong', '', request.name), full ? ' wants to join, but the room is full.' : ' wants to join.'),
            welcome, button('rr-button', 'fa-xmark', 'Decline', () => room.answer(request.id, false)));
    });
}
