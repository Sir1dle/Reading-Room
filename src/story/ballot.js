// Shows the running votes above the message box, for the host and for friends.
import { button, el, icon } from '../dom.js';

// "story" may be the real one or a friend's copy. Both have votes(), vote() and callOff().
export function createBallot({ story, players, youId, isHost }) {
    const node = el('div', 'rs-ballots');
    node.setAttribute('aria-live', 'polite');
    let shown = '';
    // Whoever hides a group decision gets the next ones as one line too, until they open one again.
    let isFolded = false;

    const nameOf = id => players.find(player => player.id === id)?.name ?? '';

    function optionRow(vote, { id, text }) {
        const names = Object.entries(vote.votes).filter(([, option]) => option === id).map(([player]) => nameOf(player)).filter(Boolean);
        const row = el('button', 'rs-vote', el('span', '', text), el('small', '', names.join(', ')));
        row.type = 'button';
        row.dataset.vote = `${vote.kind} ${id}`;
        row.disabled = !vote.voters.includes(youId);
        row.setAttribute('aria-pressed', String(vote.votes[youId] === id));
        row.addEventListener('click', () => story.vote(youId, vote.kind, vote.n, id));
        return row;
    }

    function foldButton() {
        const fold = button('rr-button rs-fold', isFolded ? 'fa-chevron-down' : 'fa-chevron-up', isFolded ? 'Show' : 'Hide', () => {
            isFolded = !isFolded;
            render();
            node.querySelector('.rs-fold')?.focus();
        });
        fold.setAttribute('aria-expanded', String(!isFolded));
        return fold;
    }

    function card(vote) {
        const canFold = vote.kind === 'path';
        const waiting = players.filter(player => !player.away && !story.isOut(player.id) && vote.voters.includes(player.id) && !vote.votes[player.id]).map(player => (player.id === youId ? 'you' : player.name));
        const canStop = vote.kind !== 'path' && (isHost || vote.by === youId);
        return el('section', 'rs-ballot', el('header', '', icon('fa-check-to-slot'), el('strong', '', vote.title),
            ...(canFold ? [foldButton()] : []),
            ...(canStop ? [button('rr-icon', 'fa-xmark', 'Call off the vote', () => story.callOff(youId))] : [])),
        ...(canFold && isFolded ? [] : [...(vote.about ? [el('p', 'rs-vote-about', vote.about)] : []),
        el('div', 'rs-vote-options', ...vote.options.map(option => optionRow(vote, option))),
        ...(waiting.length ? [el('p', 'rs-vote-wait', `Waiting for ${waiting.join(', ')}.`)] : [])]));
    }

    function render() {
        const { list, decision, refused } = story.votes();
        const shape = JSON.stringify([isFolded, list, decision, refused, players.map(player => [player.id, player.name, player.away, story.isOut(player.id)])]);
        if (shape === shown) return;
        shown = shape;
        const held = document.activeElement?.dataset?.vote;
        node.replaceChildren(...list.map(card), ...(decision ? [el('p', 'rs-decision', icon('fa-check-to-slot'), el('span', '', `The group chose: ${decision}`))] : []),
            ...(refused ? [el('p', 'rs-decision', icon('fa-hand'), el('span', '', refused))] : []));
        if (held) [...node.querySelectorAll('.rs-vote')].find(row => row.dataset.vote === held)?.focus();
    }

    return { node, render };
}
