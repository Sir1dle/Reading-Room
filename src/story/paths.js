// Group decisions: the ways the story could go next, for the players to vote on.
import { isOn } from '../ideas.js';
import { list, text } from '../reply.js';

const MAX_PATHS = 4;
export const OWN_WAY = 'own';

export const pathsExtra = {
    id: 'paths',
    key: 'paths',
    format: '"paths":[]',
    rules: () => `"paths" are 2 to ${MAX_PATHS} clearly different things the players could do next as a group, each a short sentence of at most 15 words that starts with a verb. They must be possible right now, and none may be plainly the best. Do not tell what would come of them. Leave it empty when there is nothing to decide.`,
    // They only fit the reply they were made for, so old ones are never kept.
    read(raw) {
        if (!isOn('paths')) return undefined;
        const given = list(raw).map(item => text(item, 140)).filter(Boolean);
        const paths = given.filter((item, index) => given.findIndex(other => other.toLowerCase() === item.toLowerCase()) === index).slice(0, MAX_PATHS);
        return paths.length > 1 ? paths : [];
    },
};

export const pathVote = paths => ({
    kind: 'path', title: 'What do you do next?', about: 'The AI hears what the group chose with its next reply.',
    options: [...paths.map((path, index) => ({ id: `path${index}`, text: path })), { id: OWN_WAY, text: 'None of these, we go our own way' }],
});

export const pathNote = ({ decision }) => (decision ? `[The players voted on what the group does next and chose this: ${decision}
Take the story there. How each of them goes about it is in their own messages, and those count more when they disagree with the vote.]` : '');
