// The end of a session on screen: the episode card, the awards, the newspaper and the diary. The World screen shows the same parts again later.
import { button, el, icon, portrait } from '../dom.js';
import { AWARDS, MAX_LINE } from './wrap.js';

const AWARD = { mvp: ['fa-trophy', 'MVP'], liar: ['fa-masks-theater', 'Biggest liar'], worst: ['fa-skull', 'Worst decision'] };

export const episodeView = ({ title, quotes, next }, n) => el('section', 'rz-episode',
    el('small', '', `Episode ${n}`), el('h3', '', title),
    ...quotes.map(({ who, text }) => el('blockquote', '', el('p', '', `"${text}"`), el('cite', '', who))),
    ...(next ? [el('p', 'rz-next', el('strong', '', 'Next time'), ` ${next}`)] : []));

export const newsView = ({ paper, headline, story, rumours }, n) => el('article', 'rz-paper',
    el('header', '', el('strong', '', paper || 'The News'), el('small', '', `Issue ${n}`)), el('h3', '', headline), el('p', 'rz-column', story),
    ...(rumours.length ? [el('h4', '', 'People say'), el('ul', '', ...rumours.map(rumour => el('li', '', rumour)))] : []));

export const awardsView = (awards, faceOf) => el('section', 'rz-awards', ...AWARDS.filter(id => awards[id]).map(id => {
    const [symbol, label] = AWARD[id];
    const { who, why } = awards[id];
    return el('article', 'rz-award', portrait('rz-face', who, faceOf(who)), el('div', '', el('h4', '', icon(symbol), el('span', '', label)), el('strong', '', who), el('p', '', why)));
}));

export const diaryView = lines => el('ul', 'rz-diary', ...lines.map(({ who, text }) => el('li', '', el('p', '', text), el('small', '', who))));

// "story" may be the real one or a friend's copy. "onEnd" closes the whole screen.
export function createWrapWindow({ parent, story, youName, youId, isHost, isAlone, faceOf, onEnd }) {
    let shown = '';
    let wasOpen = false;
    let over = '';

    const content = el('div', 'rz-content');
    content.setAttribute('aria-live', 'polite');
    const lines = el('div', 'rz-lines');
    const input = el('textarea', 'rz-input');
    input.rows = 2;
    input.maxLength = MAX_LINE;
    input.placeholder = 'One line about this session';
    input.setAttribute('aria-label', 'Your line for the diary');
    const save = button('rr-button rr-primary', 'fa-feather', 'Write it down', () => {
        if (!input.value.trim()) return;
        story.writeDiary(youId, input.value);
        input.value = '';
    });
    const form = el('div', 'rz-form', input, save);
    const waiting = el('p', 'rr-hint');
    const diary = el('section', 'rz-book', el('h3', '', 'Shared diary'), lines, form, waiting);
    const note = el('p', 'rz-note');
    note.setAttribute('role', 'status');
    const footer = el('div', 'rs-choices');
    const box = el('dialog', 'rr-picker rz-root', el('div', 'rr-picker-top', el('h2', '', 'End of the session'), button('rr-icon', 'fa-xmark', 'Close', () => box.close())),
        el('div', 'rz-scroll', content, diary), note, footer);
    box.setAttribute('aria-label', 'End of the session');
    box.addEventListener('close', () => box.remove());

    function open() {
        if (box.isConnected) return;
        parent.append(box);
        box.showModal();
    }
    const bar = button('rw-bar', 'fa-moon', 'The session is ending', open);
    bar.hidden = true;

    function draw(view) {
        const version = JSON.stringify([view, over, isAlone()]);
        if (version === shown) return;
        shown = version;
        const isWriting = view.phase === 'writing';
        const parts = [
            ...(view.episode ? [episodeView(view.episode, view.n)] : []),
            ...(view.awards ? [awardsView(view.awards, faceOf)] : []),
            ...(view.news ? [newsView(view.news, view.n)] : []),
        ];
        content.replaceChildren(...(isWriting ? [el('p', 'rz-wait', icon('fa-feather'), el('span', '', 'The session is being written up...'))] : parts));
        content.hidden = !isWriting && !parts.length;
        diary.hidden = !view.diary;
        if (view.diary) {
            const mine = view.diary.lines.some(({ who }) => who.toLowerCase() === youName.toLowerCase());
            lines.replaceChildren(...(view.diary.lines.length ? [diaryView(view.diary.lines)] : []));
            form.hidden = Boolean(over);
            save.querySelector('span').textContent = mine ? 'Change my line' : 'Write it down';
            waiting.textContent = view.diary.waiting.length && !isAlone() && !over ? `Still to write: ${view.diary.waiting.join(', ')}.` : '';
        }
        note.textContent = over || view.problem;
        const leave = label => button('rr-button rr-primary', 'fa-right-from-bracket', label, onEnd);
        footer.replaceChildren(...(over ? [leave('Leave')] : isHost ? [
            leave(isAlone() ? 'Leave' : 'End it for everyone'),
            button('rr-button', 'fa-book-open', 'Keep playing', () => story.resume()),
            ...(view.problem ? [button('rr-button', 'fa-rotate-right', 'Try again', () => story.retryWrap())] : []),
        ] : [button('rr-button', 'fa-book-open', 'Back to the story', () => box.close())]));
    }

    return {
        bar, open,
        update(view) {
            bar.hidden = !view;
            if (view) {
                draw(view);
                if (!wasOpen) open();
            } else if (box.isConnected) box.close();
            wasOpen = Boolean(view);
        },
        // The host ended it while this friend was still reading. Returns false when there is nothing open to read.
        showOver(message) {
            const view = story.wrap();
            if (!view || !box.isConnected) return false;
            over = message;
            box.addEventListener('close', onEnd);
            draw(view);
            return true;
        },
        close: () => { if (box.isConnected) box.close(); },
    };
}
