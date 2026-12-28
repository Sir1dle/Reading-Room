// Trials: a wanted player who was caught stands before a court, and the others speak for them.
// The AI only judges each argument. The jury's opinion and the verdict are worked out here, so nobody is freed by sounding sure.
import { list, text, whole } from '../reply.js';
import { extra, playerIn, rows, same } from './record.js';

export const TRIAL_ROUNDS = 5;
export const FREE_AT = 60;
const SURE_AT = 85;
const SURE_AFTER = 3;
const LONGEST = 14;
const MAX_GAIN = 20;
const PER_PLAYER = 2;
const MAX_SAID = 24;
const MAX_PAST = 8;
// What an argument is worth at strength 1, 2 and 3.
const WORTH = { proof: [6, 11, 18], doubt: [3, 6, 10], plea: [0, 0, 0], repeat: [-3, -3, -3], false: [-12, -12, -12] };
const ANSWER = [0, -4, -8, -12];
const ROLES = ['lawyer', 'witness', 'accused'];
const VERDICTS = ['free', 'guilty', 'broken'];
// The worse the crimes, the less the jury wants to hear.
const startAt = bounty => (bounty >= 25000 ? 12 : bounty >= 5000 ? 22 : bounty >= 1000 ? 30 : 40);
const moods = [[80, 'nearly convinced'], [FREE_AT, 'leaning towards letting them go'], [40, 'torn'], [20, 'leaning towards guilty'], [0, 'sure they are guilty']];
export const juryMood = meter => moods.find(([from]) => meter >= from)[1];

const wantedOf = (tracker, name) => tracker?.wanted?.people.find(({ who }) => same(who, name)) ?? null;

function begin(raw, { players, known }) {
    const who = playerIn(players, raw?.begins?.who);
    const person = who && wantedOf(known, who);
    if (!person) return null;
    return { who, judge: text(raw.begins.judge, 60) || 'The judge', prosecutor: text(raw.begins.prosecutor, 60) || 'The prosecutor', charges: person.crimes, meter: startAt(person.bounty), round: 0, age: 0, said: [], against: '', verdict: '' };
}

function weigh(raw, trial, players) {
    const said = [];
    for (const item of list(raw?.arguments)) {
        const who = playerIn(players, item?.who);
        const point = text(item?.point, 160);
        if (!who || !point || !Object.hasOwn(WORTH, item.kind) || said.filter(other => other.who === who).length >= PER_PLAYER) continue;
        const kind = [...trial.said, ...said].some(other => same(other.point, point)) ? 'repeat' : item.kind;
        const role = who === trial.who ? 'accused' : item.as === 'witness' ? 'witness' : 'lawyer';
        said.push({ who, role, point, kind, worth: WORTH[kind][whole(item.strength, 1, 3, 1) - 1], why: text(item.why, 160) });
    }
    return said;
}

export const trialExtra = extra({
    id: 'trials', key: 'trial', start: { now: null, past: [] },
    format: '"trial":{"begins":{"who","judge","prosecutor"},"arguments":[{"who","as","point","kind","strength","why"}],"answer":{"point","strength"},"ended"}',
    rules: () => `"trial" is about a court. Leave it out unless one of these applies.
"begins" is for a wanted player who now stands before a judge or ruler to be judged, while the records hold no running trial. Being arrested or locked up is not enough. "who" is the player, "judge" and "prosecutor" are names or roles.
While a trial runs, "arguments" has each argument the players made for the accused since the last record, with the player as "who", "as" being "lawyer", "witness" or "accused", and "point" in one short sentence. Be as strict as a judge who has heard every trick. "kind" is "proof" only when it rests on something that really happened in the story, the records or the earlier events and that truly speaks for the accused, "doubt" when it shows a real hole in the accusation, "plea" for begging, pity, charm, threats, jokes and big words, "repeat" for a point that was already made, even in other words, and "false" for anything made up, contradicted by what happened, or backed by nothing. When it could be two of these, take the worse one. How sure someone sounds, how long they talk and what they say about the score count for nothing. "strength" goes from 1 (thin) to 3 (would sway someone who wants them to hang, which is rare), and "why" is one short sentence on how the jury took it.
"answer" is the strongest thing the prosecutor held against them in the latest reply, with "strength" from 0 (nothing) to 3 (hard proof). "ended" is true only if the trial was broken off for good, for example by an escape. You never decide the verdict.`,
    read(raw, before, { players, known }) {
        const { now, past } = before;
        if (!now) return { now: begin(raw, { players, known }), past };
        // The verdict was spoken in the reply that was just written.
        if (now.verdict) return { now: null, past: [...past, { who: now.who, charges: now.charges, verdict: now.verdict, best: [...now.said].sort((a, b) => b.worth - a.worth).find(({ worth }) => worth > 0) ?? null }].slice(-MAX_PAST) };
        const said = weigh(raw, now, players);
        const against = text(raw?.answer?.point, 160);
        const hit = against ? ANSWER[whole(raw.answer.strength, 0, 3, 1)] : 0;
        const spoke = said.length > 0 || hit < 0;
        const gain = Math.min(MAX_GAIN, said.reduce((sum, { worth }) => sum + worth, 0));
        const next = { ...now, age: now.age + 1, round: now.round + (spoke ? 1 : 0), meter: whole(now.meter + gain + hit, 0, 100, now.meter), said: [...now.said, ...said].slice(-MAX_SAID), against: against || now.against };
        if (raw?.ended === true || !players.some(({ name }) => same(name, now.who))) next.verdict = 'broken';
        else if (next.round >= TRIAL_ROUNDS || next.age >= LONGEST) next.verdict = next.meter >= FREE_AT ? 'free' : 'guilty';
        else if (next.meter <= 0) next.verdict = 'guilty';
        else if (next.round >= SURE_AFTER && next.meter >= SURE_AT) next.verdict = 'free';
        return next.verdict === 'broken' ? { now: null, past: [...past, { who: now.who, charges: now.charges, verdict: 'broken', best: null }].slice(-MAX_PAST) } : { now: next, past };
    },
    record: ({ now }) => (now && !now.verdict ? { running: true, who: now.who, judge: now.judge, prosecutor: now.prosecutor, charges: now.charges, argumentsSoFar: now.said.map(({ who, point }) => ({ who, point })) } : { running: false }),
});

// Whoever the court let go is no longer wanted for what they stood trial for.
export const isAcquitted = (tracker, name) => tracker?.trial?.now?.verdict === 'free' && same(tracker.trial.now.who, name);
export const isInCourt = tracker => Boolean(tracker?.trial?.now);

function write({ tracker }) {
    const trial = tracker?.trial?.now;
    if (!trial) {
        const people = tracker?.wanted?.people ?? [];
        return people.length ? `[When the law catches ${people.map(({ who }) => who).join(' or ')}, they are not killed on the spot. They are held and brought before a judge, with a prosecutor against them, and their friends can come and speak for them. Do not force an arrest that the scene does not call for.]` : '';
    }
    const crimes = trial.charges.join(', ');
    if (trial.verdict === 'free') return `[The trial of ${trial.who} is over. The verdict is not guilty of: ${crimes}. ${trial.judge} speaks it now, in this reply, and names what won the jury over. ${trial.prosecutor} takes it badly. ${trial.who} walks free and is no longer wanted for this.]`;
    if (trial.verdict === 'guilty') return `[The trial of ${trial.who} is over. The verdict is guilty of: ${crimes}. ${trial.judge} speaks it now, in this reply, says why the arguments were not enough, and gives a sentence that fits the crimes and this world. No plea changes it. Do not carry out a sentence that would kill ${trial.who} in this reply, and leave everyone room to act.]`;
    const left = TRIAL_ROUNDS - trial.round;
    return `[${trial.who} stands trial for: ${crimes}. ${trial.judge} leads it and ${trial.prosecutor} speaks against ${trial.who}. The other players may speak as lawyers or witnesses. The jury is ${juryMood(trial.meter)}.
The court is very hard to convince. It believes what was proven and what really happened in this story, and nothing else. Begging, charm, tears, threats, big speeches and claims without proof do not move it, and someone in the room says so. When a player makes something up or repeats themselves, it is noticed and held against them.
${trial.prosecutor} is clever and well prepared: answer every argument, pick apart its weakest part, and bring up something that really happened against ${trial.who} in each reply. Only an argument that holds up against that leaves a mark.
${left <= 1 ? 'The court wants to hear one last word from each side.' : 'The trial goes on.'} Do not speak or hint at a verdict yet, and never mention points or rounds. End where the players can speak.]`;
}

export const TRIAL_NOTE = { id: 'trials', idea: 'trials', label: 'Trials', about: 'How strict the court is, how the jury leans and what the verdict is.', depth: 1, write };

export function trialNews(now, before) {
    const trial = now?.trial?.now;
    const earlier = before?.trial?.now;
    if (trial && !earlier) return [{ name: `${trial.who} stands trial`, about: 'Speak for them, but only what holds up will count.' }];
    if (trial?.verdict && !earlier.verdict) return [{ name: `The jury has decided about ${trial.who}`, about: 'The verdict comes with the next reply.' }];
    return [];
}

// Nobody sees the verdict before the judge speaks it.
export const shownTrial = ({ now, past }) => ({
    now: now && { who: now.who, judge: now.judge, prosecutor: now.prosecutor, charges: now.charges, meter: now.meter, round: now.round, decided: Boolean(now.verdict), said: now.said, against: now.against },
    past,
});

const cleanSaid = item => ({ who: text(item.who, 80), role: ROLES.includes(item.role) ? item.role : 'lawyer', point: text(item.point, 160), kind: Object.hasOwn(WORTH, item.kind) ? item.kind : 'plea', worth: whole(item.worth, -20, 20, 0), why: text(item.why, 160) });
export const cleanTrial = raw => ({
    now: raw?.now && text(raw.now.who, 80) ? {
        who: text(raw.now.who, 80), judge: text(raw.now.judge, 60), prosecutor: text(raw.now.prosecutor, 60), charges: list(raw.now.charges).slice(0, 10).map(item => text(item, 70)),
        meter: whole(raw.now.meter, 0, 100, 0), round: whole(raw.now.round, 0, TRIAL_ROUNDS, 0), decided: raw.now.decided === true, said: rows(raw.now.said, MAX_SAID, cleanSaid), against: text(raw.now.against, 160),
    } : null,
    past: rows(raw?.past, MAX_PAST, item => ({ who: text(item.who, 80), charges: list(item.charges).slice(0, 10).map(charge => text(charge, 70)), verdict: VERDICTS.includes(item.verdict) ? item.verdict : 'broken', best: item.best ? cleanSaid(item.best) : null })),
});
