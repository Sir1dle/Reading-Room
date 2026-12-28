// Where the ideas plug into a fight. Both kinds of fight call the same steps, so an idea is written once and works in each.
// A "mod" is { id, order, ...steps }. Mods always run by "order", never by which was switched on first.
// Steps that change a number get (value, facts) and return the new value: damage, heal, talk, pace, intent, left.
// Steps that only hear about something get (facts): start, joined, used, hit, fell, round. They can also call hurt(unit, amount),
// give(unit, move) for a new move, affect(unit, status) and ask({ moment, settle }) for a question to the players, see moments.js.
// "changed" gets ({ enemy, change }) after the AI changed an enemy, and "wants" returns text for that request to the AI.
// "escape()" ends the fight without a winner: whoever still stands gets away.
// "closing" gets (facts) when the fight is over and returns a list of { text, fact }: "text" for the last screen, "fact" for the story AI.
// "brings" returns text for the request that sets up the fight.
// Without mods nothing here changes a value or uses a random number.

// However many ideas are on, together they cannot change a hit, a heal or words by more than this.
const LEAST = 0.25;
const MOST = 4;

export function createRules(mods, state, { hurt = () => false, give = () => {}, affect = () => '' } = {}) {
    const escape = () => { state.outcome ||= 'escaped'; };
    const news = [];
    const sorted = [...mods].sort((a, b) => a.order - b.order);
    // Shown on the screen and in the log, right after whatever caused it.
    const say = (unit, text, tone = '') => { news.push({ type: 'note', unit, text, tone }); };
    // The flow of the fight stops here until it is answered. What "settle" says is shown right after.
    const ask = question => { news.push({ type: 'ask', ...question }); };

    const change = step => {
        const using = sorted.filter(mod => mod[step]);
        return (value, facts) => using.reduce((now, mod) => mod[step](now, { ...facts, state, say }), value);
    };
    const tell = step => {
        const using = sorted.filter(mod => mod[step]);
        return facts => using.forEach(mod => mod[step]({ ...facts, state, say, ask, hurt, give, affect, escape }));
    };
    const limited = step => {
        const run = change(step);
        return (value, facts) => Math.min(value * MOST, Math.max(value * LEAST, run(value, facts)));
    };

    return {
        damage: limited('damage'), heal: limited('heal'), talk: limited('talk'),
        pace: change('pace'), intent: change('intent'),
        // The health someone keeps when a hit would make them fall. 0 lets them fall.
        left: change('left'),
        start: tell('start'), joined: tell('joined'), used: tell('used'), hit: tell('hit'), fell: tell('fell'), round: tell('round'), changed: tell('changed'),
        closing: () => sorted.flatMap(mod => mod.closing?.({ state }) ?? []),
        * news() {
            while (news.length) yield news.shift();
        },
    };
}
