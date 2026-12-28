// What the ideas add to the records of the story. Each has its own key, so none can overwrite another or the stats.
// An idea can share its records with others, which "ids" then lists. An extra is { id, ids, key, format, rules, asks, read, record }. Without "format", or while "asks" says no, the AI is not asked for it. "read" gets what the AI sent, what was there before and { players, people, known, decision, offered, fought }, and "record" is what the AI sees of it next time.
import { lastingExtra } from '../fate.js';
import { isOn } from '../ideas.js';
import { codexExtra } from './codex.js';
import { farewellExtra } from './farewell.js';
import { pathsExtra } from './paths.js';
import { phobiaExtra } from './phobia.js';
import { REALM_EXTRAS } from './realm.js';
import { secretsExtra } from './secrets.js';
import { SELF_EXTRAS } from './self.js';

const EXTRAS = [secretsExtra, pathsExtra, codexExtra, lastingExtra, ...REALM_EXTRAS, ...SELF_EXTRAS, phobiaExtra, farewellExtra];
const isUsed = ({ id, ids = [id] }) => ids.some(isOn);
const active = () => EXTRAS.filter(isUsed);

const asking = facts => active().filter(({ asks }) => !asks || asks(facts));

export const extraFormats = (facts = { players: [] }) => asking(facts).filter(({ format }) => format).map(({ format }) => `,${format}`).join('');
export const extraRules = (facts = { players: [] }) => asking(facts).filter(({ rules }) => rules).map(({ rules }) => `\n${rules(facts)}`).join('');

export function readExtras(raw, before, context) {
    const found = {};
    for (const item of EXTRAS) {
        const { key, read } = item;
        const value = isUsed(item) || before?.[key] ? read(raw[key], before?.[key], context) : undefined;
        if (value !== undefined) found[key] = value;
    }
    return found;
}

export const recordExtras = before => Object.fromEntries(active().filter(({ key, record }) => record && before[key]).map(({ key, record }) => [key, record(before[key])]));
