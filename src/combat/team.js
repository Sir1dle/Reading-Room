// Joint attacks: two or more players spend their turns on one strike. Shared by both kinds of fight.
const COST_EACH = 10;
export const SMALLEST_COST = COST_EACH * 2;

// What a partner's turn becomes once they have joined someone else's strike.
export const JOINED = { id: 'joined', name: 'Join in', note: '', slot: 'joined', kind: 'join', power: 'normal', target: 'self', effect: '', status: '', uses: -1 };

export function teamBonus(size) {
    if (size >= 4) return 1.5;
    return { 2: 1.25, 3: 1.35 }[size] ?? 1;
}

export const joinNames = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// The groups a player can ask: any one partner, any two, or everyone who is free.
export function teamGroups(partners) {
    const pairs = partners.flatMap((first, index) => partners.slice(index + 1).map(second => [first, second]));
    const groups = [...partners.map(unit => [unit]), ...pairs];
    return partners.length > 2 ? [partners, ...groups] : groups;
}

const clean = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const sameName = name => name.trim().toLowerCase();
const groupKey = names => names.map(sameName).sort().join('|');

export function readTeams(raw) {
    return (Array.isArray(raw) ? raw : []).slice(0, 8).map(team => ({
        members: (Array.isArray(team?.members) ? team.members : []).map(name => clean(name, 80)).filter(Boolean),
        name: clean(team?.name, 40),
        target: team?.target === 'enemies' ? 'enemies' : 'enemy',
        effect: clean(team?.effect, 40),
    })).filter(team => team.name && team.members.length > 1);
}

// Uses the attack the AI wrote for exactly these players, or a plain one.
export function teamMove(teams, members, partySize) {
    const key = groupKey(members.map(unit => unit.name));
    const known = teams.find(team => groupKey(team.members) === key);
    const plain = members.length === partySize && partySize > 2 ? 'All Together' : members.length === 2 ? 'Twin Strike' : 'Team Strike';
    return {
        id: 'team', name: known?.name ?? plain, note: '', slot: 'team', kind: 'attack', power: 'heavy', status: '', uses: -1,
        target: known?.target ?? 'enemy', effect: known?.effect || 'together', cost: COST_EACH * members.length,
    };
}

export const TEAM_FORMAT = `"teams" holds up to 4 joint attacks that players can make together: {"members":[two or more exact player names],"name","target":"enemy|enemies","effect"}. Combine what those players can really do, and include one for all of them. "effect" works like a move's effect.`;
