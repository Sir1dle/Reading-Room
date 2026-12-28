// Levels and difficulty for the preview fights.
import { getDifficulty, setIdea, setOption } from '../ideas.js';
import { getSettings } from '../settings.js';
import { BEYOND, describeGrowth, grow } from './levels.js';

const LEVELS = { siridle: 12, mira: 11, noct: 14, ash: 10 };
let own = 0;
let foes = 0;

// Reads what to try from the address: "levels=on", "difficulty=hard", "level=1" or "level=???" for the first player, "foes=80" for every enemy.
export function readTrial(query) {
    const settings = getSettings();
    if (query.has('levels')) settings.leveling = query.get('levels') === 'on';
    if (query.has('difficulty')) {
        const chosen = query.get('difficulty');
        setIdea('difficulty', chosen !== 'off');
        if (chosen !== 'off') setOption('difficulty', chosen);
    }
    own = query.get('level') === '???' ? BEYOND : Number(query.get('level')) || 0;
    foes = Number(query.get('foes')) || 0;
}

export const withLevels = players => players.map((player, index) => ({ ...player, level: getSettings().leveling ? (index === 0 && own) || LEVELS[player.id] : 0 }));

// What a sample fight adds to its scene and its source.
export const withFoes = enemies => (foes ? enemies.map(enemy => ({ ...enemy, level: foes })) : enemies);
export const sampleDifficulty = getDifficulty;

export function sampleReward(player, beaten) {
    if (!player.level) return '';
    const before = { level: player.level, xp: 0 };
    return describeGrowth(before, grow(before, beaten));
}
