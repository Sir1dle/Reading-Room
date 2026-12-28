// Losing isn't the end: what a lost fight costs the party, so the story goes on from there.
// The cost is decided here and put into the stats, so the AI cannot forget it or wave it away.
import { isOn } from './ideas.js';

const MARKS = ['Scar across the face', 'Scarred hands', 'Scar over the ribs', 'Badly healed shoulder', 'Scar down the back'];
const WOUNDS = ['A leg that never healed right', 'A hand that lost its strength', 'Lungs that never recovered', 'One blind eye', 'A shoulder that never healed right'];
const MAX_EFFECTS = 5;

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const pick = (list, random) => list[Math.floor(random() * list.length)];
const personIn = (tracker, name) => tracker?.people.find(person => same(person.name, name));

// What last stands cost people for good. It is kept in the stats as "lasting", where the AI cannot change it.
const woundsOf = (tracker, name) => (tracker?.lasting ?? []).filter(item => same(item.name, name)).map(item => item.wound);
export const countLasting = (tracker, name) => woundsOf(tracker, name).length;
export const lastingExtra = { id: 'laststand', key: 'lasting', read: (_, before) => before };

function rollWound(name, tracker, random) {
    const had = woundsOf(tracker, name);
    const wound = pick(WOUNDS.filter(item => !had.includes(item)), random) ?? WOUNDS[0];
    return {
        kind: 'sacrifice', names: [name], wound, text: `${name} made it out alive, but paid for it for good: ${wound.toLowerCase()}.`,
        fact: `${name} held the enemy off alone so the others could escape, and barely made it out alive. It cost something that never heals: ${wound.toLowerCase()}.`,
    };
}

// Null when nothing was lost or the idea is off. "text" is for the players, "fact" for the story AI.
export function rollFate({ outcome, party, enemies, sacrifice = '' }, tracker, random = Math.random) {
    if (outcome === 'escaped' && sacrifice) return rollWound(sacrifice, tracker, random);
    if (!isOn('defeat') || outcome !== 'defeat' || !party.length) return null;
    const winners = [...new Set(enemies.filter(unit => unit.hp > 0).map(unit => unit.name))].join(', ') || 'the enemy';
    const names = party.map(unit => unit.name);
    const owners = names.map(name => personIn(tracker, name)).filter(person => person?.items.length);
    const kind = pick(['captured', 'scarred', ...(owners.length ? ['robbed'] : [])], random);
    if (kind === 'captured') {
        return { kind, names, text: 'You are alive, but you have been captured.', fact: `Everyone in the party is alive and now a captive of ${winners}. They come to somewhere they cannot simply walk out of.` };
    }
    if (kind === 'robbed') {
        const owner = pick(owners, random);
        const item = pick(owner.items, random);
        return { kind, names: [owner.name], item, text: `You are alive, but ${owner.name} lost something: ${item}.`, fact: `Everyone in the party is alive and was left behind. ${owner.name} no longer has this: ${item}. It is gone with ${winners}, and could be won back later.` };
    }
    const name = pick(names, random);
    const mark = pick(MARKS, random);
    return { kind, names: [name], mark, text: `You are alive, but ${name} will carry a mark from this: ${mark.toLowerCase()}.`, fact: `Everyone in the party is alive and got away or was left for dead. ${name} keeps a lasting mark: ${mark.toLowerCase()}.` };
}

export const describeFate = fate => (fate ? `${fate.fact}\nNobody in the party died. If this does not suit who beat them, let the same loss come about in a way that does. Do not undo it or make up for it right away.` : '');

// Puts the loss into the stats that follow the reply about it.
export function applyFate(tracker, fate) {
    if (!fate && !tracker.lasting) return tracker;
    const copy = structuredClone(tracker);
    const add = (person, effect) => {
        if (person) person.effects = [effect, ...person.effects.filter(item => !same(item, effect))].slice(0, MAX_EFFECTS);
    };
    if (fate?.kind === 'sacrifice') copy.lasting = [...copy.lasting ?? [], { name: fate.names[0], wound: fate.wound }];
    // The AI may leave these out, but they never go away.
    for (const { name, wound } of copy.lasting ?? []) add(personIn(copy, name), wound);
    if (!fate) return copy;
    for (const name of fate.names) {
        const person = personIn(copy, name);
        if (fate.kind === 'captured') add(person, 'Captive');
        if (fate.kind === 'scarred') add(person, fate.mark);
        if (fate.kind === 'robbed' && person) person.items = person.items.filter(item => !same(item, fate.item));
    }
    for (const person of copy.people.filter(item => item.player)) {
        const health = person.bars.find(bar => same(bar.name, 'Health'));
        if (health && health.value < 1) Object.assign(health, { value: 1, change: health.change + 1 });
    }
    return copy;
}
