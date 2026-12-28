// Every enemy fights with a set of its own moves. The AI writes them; these fill the gaps when it writes too few.
const MIN_MOVES = { minion: 3, army: 3, elite: 4, boss: 5 };
export const MAX_MOVES = 8;
const PLAIN = /^(basic |normal |simple )?(attack|strike|hit)$/i;

const hit = (name, power, target, effect, pattern, bullet, status = '') => ({ name, slot: 'attack', kind: 'attack', power, target, effect, pattern, bullet, status });
const help = (name, kind, target) => ({ name, slot: 'skill', kind, power: 'normal', target });

const SPARE = {
    human: [hit('Quick Jab', 'light', 'enemy', 'smash', 'aimed', 'orb'), hit('Wild Haymaker', 'heavy', 'enemy', 'smash', 'ring', 'star'), hit('Thrown Debris', 'normal', 'enemies', 'smash', 'bounce', 'shard'), hit('Low Sweep', 'normal', 'enemy', 'slash', 'sweep', 'shard', 'stun'), help('Second Wind', 'heal', 'self')],
    king: [hit('Royal Judgement', 'heavy', 'enemy', 'lightning', 'cross', 'crown'), hit('Tribute', 'normal', 'enemies', 'shadow', 'spiral', 'crown'), hit('Sceptre Blow', 'normal', 'enemy', 'smash', 'ring', 'orb', 'stun'), hit('Banner Charge', 'normal', 'enemy', 'slash', 'crossfire', 'spear'), help('Divine Right', 'buff', 'party')],
    knight: [hit('Overhead Cleave', 'heavy', 'enemy', 'slash', 'sweep', 'shard'), hit('Shield Rush', 'normal', 'enemy', 'smash', 'walls', 'orb', 'stun'), hit('Lunge', 'light', 'enemy', 'slash', 'aimed', 'spear', 'bleed'), hit('Whirling Steel', 'normal', 'enemies', 'slash', 'spiral', 'shard'), help('Hold the Line', 'guard', 'self')],
    hood: [hit('Whispered Hex', 'normal', 'enemy', 'shadow', 'homing', 'orb', 'poison'), hit('Black Candle', 'normal', 'enemies', 'fire', 'wave', 'flame', 'burn'), hit('Hollow Star', 'heavy', 'enemy', 'shadow', 'ring', 'star'), hit('Cold Hands', 'light', 'enemy', 'ice', 'crossfire', 'shard'), help('Dark Prayer', 'heal', 'ally')],
    beast: [hit('Pounce', 'normal', 'enemy', 'claw', 'aimed', 'shard', 'bleed'), hit('Raking Claws', 'light', 'enemy', 'claw', 'sweep', 'shard'), hit('Crushing Jaws', 'heavy', 'enemy', 'smash', 'crossfire', 'bone', 'bleed'), hit('Thrash About', 'normal', 'enemies', 'smash', 'bounce', 'orb'), help('Howl', 'buff', 'party')],
    undead: [hit('Bone Toss', 'normal', 'enemy', 'smash', 'spiral', 'bone'), hit('Rattling Rush', 'normal', 'enemy', 'claw', 'walls', 'bone'), hit('Grave Chill', 'light', 'enemies', 'ice', 'rain', 'shard'), hit('Marrow Drain', 'heavy', 'enemy', 'shadow', 'homing', 'orb', 'poison'), help('Knit Together', 'heal', 'self')],
    outlaw: [hit('Quick Draw', 'normal', 'enemy', 'shot', 'aimed', 'bullet'), hit('Ricochet', 'light', 'enemy', 'shot', 'bounce', 'bullet', 'bleed'), hit('Sand in the Eyes', 'light', 'enemy', 'smash', 'fan', 'orb', 'stun'), hit('Crossfire', 'heavy', 'enemies', 'shot', 'crossfire', 'bullet'), help('Take Cover', 'guard', 'self')],
};

const same = (a, b) => a.name.toLowerCase() === b.name.toLowerCase();
const unique = moves => moves.filter((move, index) => moves.findIndex(other => same(other, move)) === index);

export function fillMoves(moves, { kind, shape }, clean) {
    const own = unique(moves.filter(move => !PLAIN.test(move.name)));
    const spare = (SPARE[shape] ?? SPARE.human).map(clean).filter(move => !own.some(other => same(other, move)));
    // The spare attacks come first, so someone with only support moves still gets a way to fight.
    const attacks = own.filter(move => move.kind === 'attack').length;
    const missing = Math.max(0, MIN_MOVES[kind] - own.length, 2 - attacks);
    return [...own, ...spare.slice(0, missing)];
}

// New moves mid-fight replace the old ones, unless there are too few of them to stand alone.
export function changeMoves(enemy, fresh) {
    const wanted = MIN_MOVES[enemy.kind];
    const kept = enemy.moves.filter(move => !fresh.some(other => same(other, move)));
    return [...unique(fresh), ...kept.slice(0, Math.max(0, wanted - fresh.length))];
}

// Never the same move twice in a row, as long as there is another one.
export function nextMove(enemy, moves) {
    const others = moves.filter(move => move.name !== enemy.lastMove);
    const pool = others.length ? others : moves;
    const move = pool[Math.floor(Math.random() * pool.length)] ?? enemy.moves[0];
    enemy.lastMove = move.name;
    return move;
}

export const ENEMY_MOVES = `Invent each enemy's moves yourself, from what the story and their description show: their weapon, body, powers, fighting style and personality. A minion or army has 3 or 4 moves, an elite 4 or 5, a boss 5 to 7.
Give every move a name only that enemy would use. Never call one "Attack", "Strike" or "Basic Attack", and never give two enemies the same set. Within a set, vary the power, the target, the status and the effect, and include at least two different attacks. Mix in a heal, buff or guard only when it suits them.
Every elite and boss has one heavy signature move with its own animation in "effects".`;
