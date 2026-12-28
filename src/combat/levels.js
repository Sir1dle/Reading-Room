// What levels and difficulty do in a fight. Shared by both kinds of fight.
// Without leveling, units have level 0. Without a challenge, difficulty is off. Then nothing here changes a number.
export const MAX_LEVEL = 100;
// The hidden "???" level. It is a number, so it can be saved and sent like any other level.
export const BEYOND = 999;
const DOUBLE_EVERY = 20;
const OVERWHELMING = 30;
const XP_PER_LEVEL = 100;
const XP = { minion: 20, elite: 60, army: 100, boss: 160 };
// The most of a target's health one hit can take, unless the attacker is far above them.
const HIT_LIMIT = { minion: 0.6, elite: 0.35, army: 0.35, boss: 0.2, player: 0.45 };
const TICK_LIMIT = 0.15;
// A limit break may take this many times as much as other hits.
const LIMIT_REACH = 2;
// Used when the AI leaves out an enemy's level.
const USUAL_GAP = { minion: -4, elite: 3, army: 4, boss: 12 };
const USUAL_LEVEL = 50;
const BEYOND_FORCE = 20;
const BEYOND_HEALING = 5;
const BEYOND_HURT = 0.02;

// With difficulty on, this many levels make a fight unfair: the weaker side cannot hurt or persuade the stronger one.
const UNFAIR = 50;
const BRUTAL = 25;
const HARD = 10;
// "damage" is for what enemies do, and "crowd" is how much harder they hit for each player after the first, who can heal and share the hits.
// "alone" softens hits for someone with nobody to help them, and "own" for friends who each steer their own soul and so get hit more often.
// "density" and "speed" are for the attacks that players dodge. "rise" lets the fallen get up by themselves.
const CHALLENGES = {
    normal: { damage: 1, crowd: 0.2, alone: 0.7, own: 0.55, density: 1, speed: 1, rise: true },
    hard: { damage: 1.2, crowd: 0.4, alone: 1, own: 1, density: 1.25, speed: 1.15, rise: false },
    extreme: { damage: 1.45, crowd: 0.6, alone: 1, own: 1, density: 1.5, speed: 1.3, rise: false },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const bonus = (unit, kind) => unit.bonuses?.[kind] ?? 1;
export const isBeyond = unit => unit.level === BEYOND;
export const levelName = level => (level === BEYOND ? '???' : String(level));

// Null while difficulty is off. Nobody can dodge in a turn-based fight, so there a gap in level counts for less.
export function createChallenge(name, { dodging, players }) {
    const chosen = CHALLENGES[name];
    if (!chosen) return null;
    const damage = chosen.damage * (players === 1 ? chosen.alone : 1 + chosen.crowd * (players - 1));
    return dodging ? { ...chosen, damage: damage * 1.4, doubleEvery: 15 } : { ...chosen, damage: damage * 0.9, doubleEvery: 25 };
}

export function enemyLevel(enemy, players) {
    if (!players.some(player => player.level)) return 0;
    const levels = players.filter(player => player.level && !isBeyond(player)).map(player => player.level);
    const usual = levels.length ? levels.reduce((sum, level) => sum + level, 0) / levels.length + USUAL_GAP[enemy.kind] : USUAL_LEVEL;
    return clamp(Math.round(enemy.level || usual), 1, MAX_LEVEL);
}

export function isOutclassed(unit, to, challenge) {
    return Boolean(challenge && unit.level && to.level) && !isBeyond(unit) && to.level - unit.level >= UNFAIR;
}

function playerLimit(gap, challenge) {
    if (!challenge) return HIT_LIMIT.player;
    return gap >= BRUTAL ? 0.9 : gap >= HARD ? 0.65 : 0.5;
}

// "hits" holds each attacker's own share, so a strong fighter does not lend their level to the others.
// The result is 0 when none of them can hurt the target.
export function levelTogether(hits, to, challenge = null, reach = 1) {
    const againstPlayer = to.kind === 'player';
    let total = 0;
    let limited = Boolean(to.level);
    let limit = HIT_LIMIT[to.kind];
    for (const { unit, damage: plain } of hits) {
        const damage = challenge && againstPlayer ? plain * challenge.damage : plain;
        if (!unit.level || !to.level) {
            total += damage;
            continue;
        }
        if (isBeyond(unit) !== isBeyond(to)) {
            total += damage * (isBeyond(unit) ? BEYOND_FORCE : BEYOND_HURT);
            if (isBeyond(unit)) limited = false;
            continue;
        }
        const gap = unit.level - to.level;
        if (againstPlayer && isOutclassed(to, unit, challenge)) return to.maxHp;
        if (!againstPlayer && isOutclassed(unit, to, challenge)) continue;
        const strength = !challenge ? clamp(2 ** (gap / DOUBLE_EVERY), 0.25, againstPlayer ? 2 : 3)
            : againstPlayer ? clamp(2 ** (gap / challenge.doubleEvery), 0.25, 12) : clamp(2 ** (gap / DOUBLE_EVERY), 0.1, 3);
        total += damage * strength * bonus(unit, 'damage') / bonus(to, 'defence');
        if (againstPlayer) limit = playerLimit(gap, challenge);
        else if (gap >= OVERWHELMING) limited = false;
    }
    if (!limited) return total;
    return Math.min(total, to.maxHp * Math.min(0.9, limit * reach * (1 + 0.25 * (hits.length - 1))));
}

export const levelDamage = (damage, unit, to, challenge = null, move = null) => levelTogether([{ unit, damage }], to, challenge, move?.slot === 'limit' ? LIMIT_REACH : 1);

export function levelTick(amount, unit) {
    if (isBeyond(unit)) return 1;
    return unit.level ? Math.max(1, Math.min(amount, Math.round(unit.maxHp * TICK_LIMIT))) : amount;
}

export const levelHeal = (amount, unit) => amount * bonus(unit, 'healing') * (isBeyond(unit) ? BEYOND_HEALING : 1);

// With difficulty on, the further someone is above you, the less your words mean to them.
export function levelTalk(amount, unit, to, challenge = null) {
    if (isBeyond(unit)) return amount * BEYOND_FORCE;
    if (isOutclassed(unit, to, challenge)) return 0;
    const heard = challenge && unit.level && to.level ? clamp(2 ** ((unit.level - to.level) / DOUBLE_EVERY), 0.1, 1) : 1;
    return amount * bonus(unit, 'persuasion') * heard;
}

// How thick and fast an attack comes. An enemy far above its targets attacks faster too.
export function levelPace(enemy, targets, challenge) {
    if (!challenge) return { density: 1, speed: 1 };
    const levels = targets.map(unit => unit.level).filter(Boolean);
    const gap = levels.length && enemy.level ? enemy.level - levels.reduce((sum, level) => sum + level, 0) / levels.length : 0;
    const above = clamp(gap / UNFAIR, 0, 1);
    return { density: challenge.density * (1 + 0.35 * above), speed: challenge.speed * (1 + 0.25 * above) };
}

// Beating or sparing stronger enemies teaches more.
export function grow({ level, xp }, beaten, bonus = 0) {
    if (level === BEYOND) return { level, xp, gained: 0 };
    const gained = Math.round((1 + bonus) * beaten.reduce((sum, enemy) => sum + XP[enemy.kind] * clamp(2 ** ((enemy.level - level) / DOUBLE_EVERY), 0.2, 3), 0));
    const total = xp + gained;
    const reached = Math.min(MAX_LEVEL, level + Math.floor(total / XP_PER_LEVEL));
    return { level: reached, xp: reached === MAX_LEVEL ? 0 : total % XP_PER_LEVEL, gained };
}

export function describeGrowth(before, after) {
    if (before.level === BEYOND) return '';
    return after.level > before.level ? `+${after.gained} XP. Level up! You are now level ${after.level}.` : `+${after.gained} XP.`;
}

const person = ({ name, level, potential }) => (level === BEYOND ? `${name}: level ???. No level can measure them.`
    : `${name}: level ${level}.${potential ? ` At level ${MAX_LEVEL} they could become: ${potential}` : ''}`);

export function describeWorld(world) {
    if (!world) return '';
    return [
        `World: ${world.name}. ${world.summary}`,
        world.scale.length ? `Levels here: ${world.scale.map(({ level, who }) => `${level} = ${who}`).join('; ')}.` : '',
        world.stats.length ? `Stats here: ${world.stats.map(({ name, about }) => `${name} (${about})`).join('; ')}.` : '',
    ].filter(Boolean).join('\n');
}

// Added to every fight prompt while leveling is on.
export function levelRules({ world, players, challenge = '' }) {
    if (!players.some(player => player.level)) return '';
    const beyond = players.filter(isBeyond).map(player => player.name).join(', ');
    return `Fighters have levels from 1 to ${MAX_LEVEL}. Give every enemy a "level" that fits who they are in this world, not one picked to match the players. The game works out what a difference in level does.${challenge ? `
Never lower an enemy's level to be kind. An unfair fight is allowed to be unfair.${world ? '' : ' As a guide: 1 to 5 is an untrained person, 20 a trained fighter, 50 a master, 80 and above the legends of the setting.'}` : ''}
Players can only do what fits their level now. What they could become is far off: never give them moves they have not grown into yet. Attempting something beyond their level is "light" and falls short.${beyond ? `
The exception is ${beyond}, with level ???: nothing is beyond them, so whatever they attempt is "heavy" and works, and enemies can feel that something is very wrong.` : ''}
<levels>
${[describeWorld(world), ...players.map(person)].filter(Boolean).join('\n')}
</levels>`;
}

// Reminds the roleplay AI during normal chat replies.
export function storyNote({ world, player }) {
    const limits = isBeyond(player)
        ? `${player.name} is beyond the logic of levels: nothing in this world can match or measure them. Those who can sense power feel it and react to it.`
        : `Keep what ${player.name} can do true to their level now. Their potential is something to grow towards, not something they already have. Nobody near their level or above falls to a single blow.`;
    return `[Strength in this story. Levels run from 1 to ${MAX_LEVEL}.
${[describeWorld(world), person(player)].filter(Boolean).join('\n')}
${limits} Do not mention levels in the story unless the world itself has them.]`;
}
