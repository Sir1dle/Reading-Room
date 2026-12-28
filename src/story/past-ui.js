// Flashbacks on the screen: asking a friend for one, the scene itself, and the page with everything that became canon.
import { button, dialog, el, icon } from '../dom.js';
import { MAX_SAID, MAX_TOPIC } from './past.js';

// What stands between asterisks is an action, as in the chat.
const acted = text => text.split(/\*([^*]+)\*/).map((part, index) => (index % 2 ? el('em', '', part) : part));
const lineNode = (name, text) => el('p', '', el('strong', '', name), ' ', ...acted(text));

export function createPastView({ parent, story, players, youId, isHost }) {
    const node = el('section', 'rs-ballot ro-skip');
    node.hidden = true;
    const head = el('strong');
    const stop = button('rr-icon', 'fa-xmark', 'Stop the flashback', askStop);
    const about = el('p', 'rs-vote-about');
    const log = el('div', 'ro-scene');
    log.tabIndex = 0;
    log.setAttribute('role', 'log');
    log.setAttribute('aria-label', 'The flashback');
    const input = el('textarea', 'rs-edit');
    input.maxLength = MAX_SAID;
    input.placeholder = 'What did you say or do back then?';
    input.setAttribute('aria-label', 'Your part of the flashback');
    const say = button('rr-button rr-primary', 'fa-feather', 'Add it', () => {
        if (!input.value.trim()) {
            input.focus();
            return;
        }
        story.recall(youId, { do: 'say', text: input.value });
        input.value = '';
    });
    const agree = button('rr-button', 'fa-check', 'This is how it was', () => story.recall(youId, { do: 'agree' }));
    const desk = el('div', 'ro-form', input, el('div', 'rs-choices', say, agree));
    const wait = el('p', 'rs-vote-wait');
    node.append(el('header', '', icon('fa-clock-rotate-left'), head, stop), about, log, desk, wait);
    let shown = '';

    const nameOf = id => players.find(player => player.id === id)?.name ?? '';

    function askStop() {
        const box = dialog(parent, 'Stop the flashback?', el('p', '', 'What was written in it is lost, and it does not become part of the story.'), el('div', 'rs-choices',
            button('rr-button rr-primary', 'fa-xmark', 'Stop it', () => {
                box.close();
                story.recall(youId, { do: 'stop' });
            }), button('rr-button', 'fa-clock-rotate-left', 'Keep playing', () => box.close())));
    }

    function open() {
        const others = players.filter(player => player.id !== youId);
        const topic = el('input', 'ro-input');
        topic.maxLength = MAX_TOPIC;
        topic.placeholder = 'The night we met, the promise at the river...';
        topic.setAttribute('aria-label', 'What it is about');
        const ask = others.map(player => {
            const go = button('rr-button', 'fa-clock-rotate-left', `Ask ${player.name}`, () => {
                if (!topic.value.trim()) {
                    topic.focus();
                    return;
                }
                box.close();
                story.recall(youId, { do: 'ask', to: player.id, text: topic.value });
            });
            go.disabled = Boolean(player.away) || story.isOut(player.id);
            return go;
        });
        const box = dialog(parent, 'Flashback', el('p', '', 'You and a friend act out a scene from your shared past while the others watch. Once you both agree on it, it really happened, and the AI treats it that way.'), topic, el('div', 'rs-choices', ...ask));
        topic.focus();
    }

    return {
        node, open,
        // The writing box is never built again, so nothing you typed is lost.
        update(view) {
            const shape = JSON.stringify([view, players.map(player => [player.id, player.name])]);
            if (shape === shown) return;
            shown = shape;
            const wasHidden = node.hidden;
            node.hidden = !view;
            if (!view) {
                input.value = '';
                return;
            }
            const { title, who, lines, agreed, saving } = view;
            const plays = who.includes(youId);
            const other = nameOf(who.find(id => id !== youId));
            head.textContent = `Flashback: ${title}`;
            stop.hidden = saving || !(plays || isHost);
            about.textContent = saving ? 'It becomes part of the story...' : plays ? `Only you and ${other} write in it. The others watch.` : `${who.map(nameOf).join(' and ')} play it. You are watching.`;
            const atEnd = wasHidden || log.scrollHeight - log.scrollTop - log.clientHeight < 60;
            log.hidden = !lines.length;
            log.replaceChildren(...lines.map(line => lineNode(nameOf(line.who), line.text)));
            if (atEnd) log.scrollTop = log.scrollHeight;
            desk.hidden = !plays || saving;
            agree.disabled = !lines.length || agreed.includes(youId);
            wait.textContent = saving || !agreed.length ? '' : agreed.includes(youId) ? `You agreed. Waiting for ${other}.` : `${agreed.map(nameOf).join(' and ')} agreed to the scene as it is now.`;
            wait.hidden = !wait.textContent;
        },
    };
}

// The World page. "canForget" says whether you may take a memory out again.
export function drawPast(memories, { canForget, onForget }) {
    return [...memories].reverse().map(memory => el('section', 'rw-row', el('h3', '', el('span', '', memory.title)), el('p', 'rw-soft', memory.who.join(' and ')),
        ...memory.lines.map(line => lineNode(line.who, line.text)),
        ...(canForget(memory) ? [button('rr-button', 'fa-eraser', 'Forget it', () => onForget(memory))] : [])));
}
