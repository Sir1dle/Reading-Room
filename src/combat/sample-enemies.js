// Enemies for the sample fights, in the format the AI writes. Both fight modes use them.
const strike = (name, power, target, effect, pattern, bullet, status = '') => ({ name, slot: 'attack', kind: 'attack', power, target, effect, status, pattern, bullet });
const support = (name, kind, target, effect) => ({ name, slot: 'skill', kind, power: 'normal', target, effect });
const look = (...tags) => ({ character: '', name: '', tags });

export const FOES = {
    king: [{
        name: 'The King', gender: 'male', voice: 'booming', kind: 'boss', color: '#e2385a', shape: 'king', temper: 'hard', lines: ['Kneel, worms.', 'You bore me.', 'My throne has outlived better.'], picture: look('king', 'crown', '1boy', 'beard', 'grey_hair', 'cape'),
        moves: [
            strike('Royal Cleave', 'normal', 'enemy', 'slash', 'sweep', 'blade', 'bleed'),
            strike('Crown of Ruin', 'heavy', 'enemy', 'Crown of Ruin', 'ring', 'crown'),
            strike('House of Spades', 'normal', 'enemies', 'House of Spades', 'spiral', 'card'),
            strike('Cut the Deck', 'light', 'enemy', 'slash', 'crossfire', 'card'),
            strike('Kneel', 'light', 'enemies', 'shadow', 'rain', 'spear'),
            support('Long Live the King', 'heal', 'self', 'heal'),
        ],
    }],
    army: [
        { name: 'Bone Legion', gender: 'none', voice: 'rattle', kind: 'army', count: 240, color: '#8fc46b', shape: 'undead', temper: 'never', lines: ['*rattle rattle*', 'JOIN US', '*two hundred jaws click*'], picture: look('skeleton', 'armor', 'no_humans', 'helmet', 'sword', 'skull'), moves: [
            strike('Arrow Volley', 'normal', 'enemies', 'Arrow Volley', 'rain', 'spear'),
            strike('Overrun', 'heavy', 'enemy', 'smash', 'walls', 'bone'),
            strike('Skull Toss', 'normal', 'enemy', 'smash', 'bounce', 'skull'),
            strike('Rattling Advance', 'light', 'enemies', 'claw', 'wave', 'bone'),
        ] },
        { name: 'Grave Hound', gender: 'none', voice: 'growl', kind: 'minion', color: '#b7c25a', shape: 'beast', temper: 'easy', lines: ['Grrr...', '*sniff sniff*'], picture: look('wolf', 'black_fur', 'no_humans', 'glowing_eyes', 'fangs'), moves: [
            strike('Throat Lunge', 'normal', 'enemy', 'claw', 'aimed', 'shard', 'bleed'),
            strike('Dig Up a Bone', 'light', 'enemy', 'smash', 'bounce', 'bone'),
            support('Grave Howl', 'buff', 'party', 'guard'),
        ] },
        { name: 'Rot Hound', gender: 'none', voice: 'gurgle', kind: 'minion', color: '#6fae7a', shape: 'beast', temper: 'easy', lines: ['*wet growl*', 'Awoo...'], picture: look('wolf', 'monster', 'no_humans', 'glowing_eyes', 'fangs', 'sharp_teeth'), moves: [
            strike('Foul Bite', 'light', 'enemy', 'claw', 'crossfire', 'drop', 'poison'),
            strike('Plague Breath', 'normal', 'enemies', 'shadow', 'fan', 'drop', 'poison'),
            strike('Shake Off the Worms', 'light', 'enemy', 'smash', 'rain', 'orb'),
        ] },
    ],
    caller: [{
        name: 'Gravecaller', gender: 'male', voice: 'ghostly', kind: 'elite', color: '#4fe0a0', shape: 'hood', temper: 'normal', lines: ['Rise. Again.', 'Death is only a delay.'], picture: look('necromancer', 'hood', '1boy', 'black_robe', 'skull', 'staff', 'green_fire'), moves: [
            strike('Soul Rot', 'normal', 'enemy', 'shadow', 'homing', 'flame', 'poison'),
            strike('Lantern of the Lost', 'heavy', 'enemies', 'Lantern of the Lost', 'wave', 'skull'),
            strike('Cold Grave', 'light', 'enemy', 'ice', 'walls', 'bone', 'stun'),
            support('Raise the Fallen', 'heal', 'ally', 'heal'),
        ],
    }],
    outlaws: [
        { name: 'Lefty', gender: 'male', voice: 'squeaky', kind: 'minion', color: '#d9a05a', shape: 'outlaw', temper: 'easy', lines: ['Rosa, they are staring!', 'Hands up! Please?'], picture: look('cowboy_hat', 'handgun', '1boy', 'bandana', 'brown_hair'), moves: [
            strike('Wrong Hand Shot', 'normal', 'enemy', 'shot', 'aimed', 'bullet'),
            strike('Panic Fire', 'light', 'enemies', 'shot', 'rain', 'bullet'),
            strike('Thrown Boot', 'light', 'enemy', 'smash', 'bounce', 'orb', 'stun'),
        ] },
        { name: 'Red Creek Rosa', gender: 'female', voice: 'smooth', kind: 'elite', color: '#ff9a3c', shape: 'outlaw', temper: 'normal', lines: ['Dance for me.', 'Wrong town, friend.', 'Six shots. Count them.'], picture: look('cowboy_hat', 'revolver', '1girl', 'red_hair', 'poncho', 'belt'), moves: [
            strike('Fan the Hammer', 'normal', 'enemies', 'shot', 'fan', 'bullet'),
            strike('Red Creek Farewell', 'heavy', 'enemy', 'Red Creek Farewell', 'ring', 'flame', 'burn'),
            strike('Boot Knife', 'light', 'enemy', 'slash', 'crossfire', 'blade', 'bleed'),
            strike('Marked for Dead', 'normal', 'enemy', 'shot', 'homing', 'bullet'),
        ] },
        { name: 'Old Finch', gender: 'male', voice: 'creaky', kind: 'minion', color: '#c98f7a', shape: 'outlaw', temper: 'hard', lines: ['Hmph.', 'Too old for this.'], picture: look('old_man', 'rifle', '1boy', 'beard', 'hat', 'scar'), moves: [
            strike('Buffalo Round', 'heavy', 'enemy', 'shot', 'aimed', 'bullet'),
            strike('Bullwhip', 'light', 'enemy', 'slash', 'sweep', 'shard', 'stun'),
            strike('Barn Door Buckshot', 'normal', 'enemies', 'shot', 'walls', 'bullet'),
            support('Swig of Rye', 'heal', 'self', 'heal'),
        ] },
    ],
};

const guard = (name, ...moves) => ({ name, gender: 'male', voice: 'metallic', kind: 'minion', color: '#c98a5a', shape: 'knight', temper: 'easy', lines: ['For the crown!', 'Halt!', 'I only work here...'], picture: look('knight', 'full_armor', '1boy', 'helmet', 'polearm', 'cape'), moves });
export const GUARDS = [
    guard('Royal Guard', strike('Halberd Swing', 'normal', 'enemy', 'slash', 'sweep', 'spear'), strike('Changing of the Guard', 'light', 'enemies', 'slash', 'walls', 'spear'), support('Shield Wall', 'guard', 'self', 'guard')),
    guard('Royal Sentinel', strike('Gate Slam', 'normal', 'enemy', 'smash', 'crossfire', 'orb', 'stun'), strike('Pike Rush', 'normal', 'enemy', 'slash', 'aimed', 'spear', 'bleed'), support('Sound the Horn', 'buff', 'party', 'guard')),
];

export const BURNING_KING = {
    name: 'The King', color: '#ff7a2e', lines: ['Burn with me!', 'I will not kneel!', 'This crown is MINE!'],
    moves: [
        strike('Burning Decree', 'normal', 'enemies', 'fire', 'fan', 'flame', 'burn'),
        strike('Crown of Ruin', 'heavy', 'enemy', 'Crown of Ruin', 'ring', 'crown'),
        strike('Royal Hunt', 'normal', 'enemy', 'shadow', 'homing', 'crown'),
        strike('All In', 'heavy', 'enemies', 'House of Spades', 'cross', 'card'),
        strike('Last Candle', 'light', 'enemy', 'fire', 'wave', 'flame', 'burn'),
    ],
};
