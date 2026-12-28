// Pretend friends for the preview, so the party chat has someone in it.
import { createTalk } from './chat.js';

const REPLIES = ['Got it.', 'Okay, I will cover you.', 'Careful, a big attack is coming.', 'Good plan.'];

export function sampleTalk(players, youId) {
    const talk = createTalk(youId);
    const friends = players.filter(player => player.id !== youId);
    let turn = 0;
    talk.add(friends[0].id, 'Should we strike together?');
    return {
        ...talk,
        send(text) {
            if (!text.trim()) return;
            talk.send(text);
            const friend = friends[turn % friends.length];
            const reply = /together|team|all of us|everyone/i.test(text) ? 'I am in. Say when.' : REPLIES[turn % REPLIES.length];
            turn += 1;
            setTimeout(() => talk.add(friend.id, reply), 900);
        },
    };
}
