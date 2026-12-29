// The notes the story AI gets on top of the host's own preset. The host can read each one, and turn it off, in the roleplay screen.
import { isOn } from '../ideas.js';
import { tierNote } from '../tiers.js';
import { arrivalNote } from './arrival.js';
import { codexNote } from './codex.js';
import { FAREWELL_IDEAS, farewellNote } from './farewell.js';
import { pastNote } from './past.js';
import { pathNote } from './paths.js';
import { phobiaNote } from './phobia.js';
import { REALM_NOTES } from './realm.js';
import { repeatNote } from './repeats.js';
import { secretsNote } from './secrets.js';
import { skipNote } from './skip.js';
import { driven, rollOf, SELF_NOTES } from './self.js';
import { splitNote } from './split.js';
import { summaryNote } from './summary.js';
import { thinkingNote } from './thinking.js';
import { describeTracker } from './tracker.js';
import { whisperNote } from './whisper.js';
import { WRAP_NOTES } from './wrap.js';

const names = players => players.map(player => player.name).join(', ');

function partyNote({ players, hostName, posted, tracker, skip, arrivals = [] }) {
    if (players.length < 2) return '';
    const moved = driven(tracker);
    const quiet = skip ? [] : players.filter(player => !posted.includes(player.id)).map(player => player.name);
    return `[This is a group roleplay. ${players.length} real people play in it, each with their own character:
${players.map(player => `${player.name}: ${player.description || 'no description given'}`).join('\n')}
Messages start with the name of the character they belong to. A message without a name is from ${hostName}.
Never write actions, words, thoughts or decisions for ${names(players)}.${moved.length ? ` The one exception is the single thing another note allows for ${moved.join(' and ')}.` : ''}${arrivals.length ? ` You may only describe how ${arrivals.map(({ name }) => name).join(' and ')} come into the story, as another note says.` : ''} Answer what each of them did since your last reply, in the order it makes sense, and give no one's action less weight because someone else wrote more. End where all of them can act.${quiet.length && quiet.length < players.length ? `\n${quiet.join(', ')} did nothing this time. Leave them where they are without deciding anything for them.` : ''}]`;
}

function stateNote({ tracker }) {
    const state = describeTracker(tracker);
    return state && `[How things stand before your reply. This is the record to go by when older messages disagree:
${state}
Let these show through what people do, how they speak and what they can manage. Someone hurt or exhausted acts like it. Never list these numbers or this record in the story.]`;
}

function fightNote({ fightResult }) {
    return fightResult && `[A fight was just played out separately. This is what happened, and it is final:
${fightResult}
Continue from right after it. Do not replay the fight or change how it ended.]`;
}

// The apps put notes of the same depth in the order of their ids, so the id "yours" keeps this one behind the others.
function ownVoiceNote({ players, tracker, skip, arrivals = [] }) {
    if (!players.length) return '';
    const who = names(players);
    const moved = driven(tracker);
    const allowed = [
        moved.length && `the single thing another note allows for ${moved.join(' and ')}`,
        arrivals.length && `how ${arrivals.map(({ name }) => name).join(' and ')} come into the story, without speech or thoughts`,
        skip && 'a short, general account of how the skipped time passed, without speech or decisions',
    ].filter(Boolean);
    return `[Strict rule for this reply. It stands above every other instruction and above how earlier replies were written.
${who}: played by real people. Only they decide what their characters say, do, think and feel.
- Write no dialogue for them, not even one word, a paraphrase or a repeat of what they just wrote.
- Write no new action, movement, expression, reaction, thought, feeling or decision for them.
- You write the world and everyone else. Show what others do to them and what they could see, hear or physically feel, then leave the response to them.
- When someone asks them something, or the next step is theirs, end the reply right there. Do not answer for them and do not skip past it. A shorter reply is better than one that plays them.${allowed.length ? `\nThe only exception this time: ${allowed.join('; ')}.` : ''}
Check every sentence before you write it: if one of them is the one speaking, acting or thinking in it, leave it out.]`;
}

const talentNote = ({ players, tracker }) => tierNote(players.map(({ name }) => ({ name, roll: rollOf(name, tracker) })));

// "depth" is how many messages from the end a note is placed. Lower means the AI pays more attention to it.
// A note with an "idea" only exists while that idea, or one of several, is on. A "hidden" one would spoil the story, so its text is not shown to the host.
export const NOTES = [
    { id: 'summary', idea: 'summary', label: 'Summary', about: 'What happened in older messages.', depth: 4, write: summaryNote },
    { id: 'tiers', idea: 'tiers', label: 'Stat roll', about: 'How gifted each player is, from their roll.', depth: 4, write: talentNote },
    { id: 'party', label: 'Who is playing', about: 'Every player\'s character, and the rule not to write for them.', depth: 4, write: partyNote },
    { id: 'state', label: 'Current stats', about: 'The scene, everyone\'s stats, moods, items and feelings.', depth: 1, write: stateNote },
    { id: 'secrets', idea: 'secrets', hidden: true, label: 'Secrets', about: 'What the story hides from you. The text stays closed so it does not spoil anything.', depth: 4, write: secretsNote },
    { id: 'codex', idea: 'codex', hidden: true, label: 'Codex', about: 'How much each character opens up to each player, and what they hide. The text stays closed so it does not spoil anything.', depth: 4, write: codexNote },
    ...REALM_NOTES,
    ...SELF_NOTES,
    { id: 'phobias', idea: 'phobias', hidden: true, label: 'Phobias', about: 'What each player is secretly afraid of. The text stays closed because it is nobody else\'s business.', depth: 4, write: phobiaNote },
    { id: 'farewell', idea: FAREWELL_IDEAS, label: 'The dead', about: 'Who died, their last words, and the letters that were opened. Letters of the living are never in it.', depth: 2, write: farewellNote },
    ...WRAP_NOTES,
    { id: 'whispers', idea: 'whispers', hidden: true, label: 'Private whispers', about: 'What players whispered to each other. The text stays closed because it is not meant for you.', depth: 4, write: whisperNote },
    { id: 'past', idea: 'flashbacks', label: 'Flashbacks', about: 'The scenes from the past the players acted out, which really happened.', depth: 4, write: pastNote },
    { id: 'arrival', idea: 'arrival', label: 'Late arrival', about: 'Who just joined and how they want to come into the story, sent once with the next reply.', depth: 0, write: arrivalNote },
    { id: 'paths', idea: 'paths', label: 'Group decision', about: 'What the group voted for, sent once with the next reply.', depth: 0, write: pathNote },
    { id: 'skip', idea: 'skip', label: 'Time skip', about: 'How much time the group skipped, sent once with the next reply.', depth: 0, write: skipNote },
    { id: 'split', idea: 'split', label: 'Split party', about: 'That the two groups meet again, sent once with the next reply.', depth: 0, write: splitNote },
    { id: 'fight', label: 'Last fight', about: 'How a fight ended, sent once with the next reply.', depth: 0, write: fightNote },
    { id: 'repeats', idea: 'repeats', label: 'No repeats', about: 'The phrases the AI used too often lately. Empty while there are none.', depth: 0, write: repeatNote },
    { id: 'thinking', idea: 'thinking', label: 'Keep thinking hidden', about: 'Asks the AI to think only inside the thinking tag, and to mark where the reply begins.', depth: 0, write: thinkingNote },
    { id: 'yours', idea: 'ownvoice', label: 'Don\'t speak for me', about: 'The strict rule that the AI never speaks, acts or thinks for a player, sent last with every reply.', depth: 0, write: ownVoiceNote },
];

// Returns the notes that would be sent right now, including empty ones, so the host can see what is missing and why.
export function writeNotes(facts, off = []) {
    return NOTES.filter(({ idea }) => !idea || [idea].flat().some(isOn)).map(({ id, label, about, depth, hidden = false, write }) => ({ id, label, about, depth, hidden, on: !off.includes(id), text: write(facts) || '' }));
}
