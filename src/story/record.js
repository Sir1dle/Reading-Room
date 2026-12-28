// Small helpers for what the ideas add to the records of the story.
import { isOn } from '../ideas.js';
import { list, text } from '../reply.js';

export const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const nextNumber = items => Math.max(0, ...items.map(({ n }) => n)) + 1;
export const playerIn = (players, name) => players.find(player => same(player.name, text(name, 60)))?.name ?? '';
export const whoIn = (players, name) => (['all', 'everyone'].includes(text(name, 60).toLowerCase()) ? players.map(player => player.name) : [playerIn(players, name)].filter(Boolean));

// An idea that is switched off keeps what it had, without changing it.
export const extra = ({ id, key, start, read, ...rest }) => ({ id, key, ...rest, read: (raw, before, context) => (isOn(id) ? read(raw, before ?? start, context) : before) });

// For what arrives at a friend.
export const words = (value, count, max) => list(value).slice(0, count).map(item => text(item, max)).filter(Boolean);
export const rows = (value, count, read) => list(value).slice(0, count).map(item => read(item ?? {}));
