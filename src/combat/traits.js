// What some ideas need to know about the fighters. All of them share one question to the AI, which is only asked while such an idea is on.
// A mod can have "traits": { enemy: { key: { about, options, fallback } }, player: {...} }. Fighters then carry the answers as "traits".
// A trait with "max" instead of "options" is a few words of the AI's own, no longer than that.
const SIDES = [['enemy', 'enemy'], ['player', 'player']];

const wanted = (mods, side) => Object.entries(Object.assign({}, ...mods.map(mod => mod.traits?.[side] ?? {})));

// Added to the end of the prompts that bring in fighters. Empty when no idea asks for anything.
export function traitRules(mods) {
    const lines = SIDES.flatMap(([side, name]) => {
        const keys = wanted(mods, side);
        if (!keys.length) return [];
        return [`Also give every ${name} "traits": {${keys.map(([key, { options }]) => `"${key}":"${options?.join('|') ?? ''}"`).join(',')}}.`, ...keys.map(([key, { about }]) => `"${key}" is ${about}`)];
    });
    return lines.length ? `\n\n<traits>\n${lines.join('\n')}\nJudge these by who they really are in the story, not by what would make the fight easier.\n</traits>` : '';
}

function readTrait(value, { options, max, fallback }) {
    if (options) return options.includes(value) ? value : fallback;
    return (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '') || fallback;
}

// Returns {} without such ideas, so fighters stay exactly as they were.
export function readTraits(raw, side, mods) {
    const keys = wanted(mods, side);
    if (!keys.length) return {};
    return { traits: Object.fromEntries(keys.map(([key, trait]) => [key, readTrait(raw?.traits?.[key], trait)])) };
}
