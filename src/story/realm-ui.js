// The World screen: what the world remembers of the party, with one page for each idea that is on. The doom clock also shows above the story.
import { button, dialog, el, icon, portrait } from '../dom.js';
import { drawFarewell } from './farewell-ui.js';
import { drawPast } from './past-ui.js';
import { drawQuotes } from './quotes-ui.js';
import { MIDNIGHT, standingOf } from './realm.js';
import { drawSelf, SELF_PAGES } from './self-ui.js';
import { FREE_AT, juryMood, TRIAL_ROUNDS } from './trial.js';
import { awardsView, diaryView, episodeView, newsView } from './wrap-ui.js';

const PAGES = {
    doom: ['fa-hourglass-half', 'Doom clock', 'Nothing is coming yet. The clock starts with one of the next replies.'],
    butterfly: ['fa-code-branch', 'Your choices', 'No choice has shaped the story yet.'],
    wanted: ['fa-scroll', 'Wanted', 'Nobody is wanted. Keep it that way, or do not.'],
    trials: ['fa-scale-balanced', 'Trials', 'Nobody stood trial yet. It happens when the law catches someone who is wanted.'],
    reputation: ['fa-people-group', 'Reputation', 'Nobody has an opinion of you yet.'],
    titles: ['fa-crown', 'Titles', 'Nobody has earned a name yet.'],
    lies: ['fa-comment-slash', 'Your lies', 'No lie of yours is going around.'],
    ruins: ['fa-house-crack', 'Ruins', 'Every place you visited still stands.'],
    ...SELF_PAGES,
    farewell: ['fa-envelope', 'Farewell', ''],
    past: ['fa-clock-rotate-left', 'Shared past', 'No scene from the past was played yet. Two of you can start one with Flashback.'],
    quotes: ['fa-quote-left', 'Quote wall', 'Nothing is on the wall yet. Use the pin on a message to put a line up.'],
    lives: ['fa-user-clock', 'While you were away', 'You have not met anyone again yet.'],
    news: ['fa-newspaper', 'World news', 'Nothing was printed yet. The first paper comes when you end a session.'],
    episode: ['fa-clapperboard', 'Episodes', 'No episode has ended yet. It happens when you end a session.'],
    awards: ['fa-trophy', 'Party awards', 'No awards yet. They are given when you end a session.'],
    diary: ['fa-book-bookmark', 'Shared diary', 'The diary is still empty. Everyone writes a line when a session ends.'],
};
const KIND_ICON = { place: 'fa-location-dot', group: 'fa-flag', person: 'fa-user' };
const LIE_END = { '': 'Still believed', exposed: 'Exposed', believed: 'You talked your way out' };

const ROLE = { lawyer: 'as a lawyer', witness: 'as a witness', accused: 'in their own defence' };
const TOOK = { proof: 'It counted', doubt: 'It raised doubt', plea: 'It moved nobody', repeat: 'Heard before', false: 'It backfired' };
const VERDICT = { free: 'Not guilty', guilty: 'Guilty', broken: 'Broken off' };

const names = who => (who.length > 2 ? `${who.slice(0, -1).join(', ')} and ${who.at(-1)}` : who.join(' and '));
const hoursLeft = ({ hour, struck }) => (struck ? 'It has happened' : hour >= MIDNIGHT ? 'Midnight. It happens now' : `${MIDNIGHT - hour} ${MIDNIGHT - hour === 1 ? 'hour' : 'hours'} to midnight`);

function clockFace(hour) {
    const face = el('div', 'rw-clock');
    face.setAttribute('role', 'img');
    face.setAttribute('aria-label', `The clock stands at ${hour} of ${MIDNIGHT}`);
    const ticks = Array.from({ length: MIDNIGHT }, (_, index) => `<line x1="50" y1="7" x2="50" y2="${index % 3 ? 12 : 16}" transform="rotate(${index * 30} 50 50)"/>`).join('');
    const length = 2 * Math.PI * 38;
    face.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="rw-rim" cx="50" cy="50" r="46"/><circle class="rw-gone" cx="50" cy="50" r="38" stroke-dasharray="${length * hour / MIDNIGHT} ${length}" transform="rotate(-90 50 50)"/><g class="rw-ticks">${ticks}</g><line class="rw-hand" x1="50" y1="56" x2="50" y2="20" transform="rotate(${hour * 30} 50 50)"/><circle class="rw-pin" cx="50" cy="50" r="3.5"/></svg>`;
    return face;
}

// How far the jury is, with a mark where they would let the accused go.
function juryMeter(meter) {
    const fill = el('span');
    fill.style.width = `${meter}%`;
    const goal = el('i');
    goal.style.left = `${FREE_AT}%`;
    const node = el('div', `rw-jury${meter >= FREE_AT ? ' rw-freeing' : ''}`, fill, goal);
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', `The jury is at ${meter} of 100, and ${FREE_AT} is needed to go free`);
    return node;
}

export function createRealm({ parent, faceOf, youName = '', isHost = false, act = () => {}, onLetter = () => {}, onForget = () => {}, onUnpin = () => {} }) {
    let parts = [];
    let page = '';
    let shown = '';
    let shownBar = '';
    let shownCourt = '';
    let shownOffer = '';

    function askForget(memory) {
        const ask = dialog(box, 'Forget this scene?', el('p', '', 'It no longer counts as part of the story. The message in the chat stays, and you can delete it there.'), el('div', 'rs-choices',
            button('rr-button rr-primary', 'fa-eraser', 'Forget it', () => {
                ask.close();
                onForget(memory.n);
            }), button('rr-button', 'fa-xmark', 'Keep it', () => ask.close())));
        // Closing this window must not close the one behind it.
        ask.addEventListener('close', event => event.stopPropagation());
    }

    function askUnpin(n) {
        const ask = dialog(box, 'Take this quote down?', el('p', '', 'It leaves the wall for everyone. The message in the chat stays.'), el('div', 'rs-choices',
            button('rr-button rr-primary', 'fa-trash', 'Take it down', () => {
                ask.close();
                onUnpin(n);
            }), button('rr-button', 'fa-xmark', 'Keep it', () => ask.close())));
        ask.addEventListener('close', event => event.stopPropagation());
    }

    const DRAW = {
        quotes: quotes => drawQuotes(quotes, { canRemove: ({ by }) => isHost || by.trim().toLowerCase() === youName.trim().toLowerCase(), onRemove: askUnpin }),
        past: memories => drawPast(memories, { canForget: ({ who }) => isHost || who.includes(youName), onForget: askForget }),
        ...drawSelf({ youName, act }),
        farewell: value => drawFarewell(value, { youName, act, onLetter }),
        doom: clock => [el('div', 'rw-doom', clockFace(clock.hour), el('div', '', el('h3', '', clock.name), el('p', 'rw-left', hoursLeft(clock)), el('p', '', clock.about), ...(clock.why ? [el('p', 'rw-soft', `What moved it last: ${clock.why}`)] : [])))],
        // The newest choice is on top, and the paths not taken branch off from the way the party went.
        butterfly: choices => [el('ol', 'rw-map', ...[...choices].reverse().map(({ who, did, instead, effects }) => el('li', '',
            el('div', 'rw-taken', el('small', '', who), el('strong', '', did), ...effects.map(what => el('p', 'rw-effect', icon('fa-arrow-turn-up'), el('span', '', what)))),
            ...(instead.length ? [el('ul', 'rw-paths', ...instead.map(other => el('li', '', el('small', '', 'Not taken'), other)))] : []))))],
        wanted: ({ coin, people }) => [el('div', 'rw-posters', ...people.map(({ who, bounty, crimes }) => el('article', 'rw-poster', el('h3', '', 'Wanted'), portrait('rw-face', who, faceOf(who)), el('strong', '', who),
            el('ul', '', ...crimes.map(crime => el('li', '', crime))), el('p', 'rw-price', `${bounty.toLocaleString('en')} ${coin || 'coins'}`))))],
        trials: ({ now, past }) => [
            ...(now ? [el('section', 'rw-court',
                el('div', 'rw-accused', portrait('rw-seat', now.who, faceOf(now.who)), el('div', '', el('h3', '', `${now.who} stands trial`), el('p', '', `For ${now.charges.join(', ')}.`), el('p', 'rw-soft', `${now.judge} leads it. ${now.prosecutor} speaks against ${now.who}.`))),
                juryMeter(now.meter),
                el('p', '', now.decided ? 'The jury has decided. The verdict comes with the next reply.' : `The jury is ${juryMood(now.meter)}. Round ${Math.min(now.round + 1, TRIAL_ROUNDS)} of ${TRIAL_ROUNDS}.`),
                ...(now.against ? [el('p', 'rw-against', el('strong', '', now.prosecutor), ` ${now.against}`)] : []),
                el('ul', 'rw-said', ...[...now.said].reverse().map(({ who, role, point, kind, worth, why }) => el('li', '', el('p', '', el('strong', '', who), ` ${ROLE[role]}`), el('p', '', point), el('p', worth < 0 ? 'rw-bad' : 'rw-soft', `${TOOK[kind]}. ${why}`)))),
                ...(now.said.length || now.decided ? [] : [el('p', 'rr-hint', 'Nobody has spoken for them yet. Point to things that really happened. Begging, repeating and making things up does not help.')]))] : []),
            ...[...past].reverse().map(({ who, charges, verdict, best }) => el('section', 'rw-row rw-over', el('h3', '', el('span', '', who)), el('strong', verdict === 'guilty' ? 'rw-bad' : '', VERDICT[verdict]), el('p', '', `Accused of ${charges.join(', ')}.`), ...(best ? [el('p', 'rw-soft', `What helped most, from ${best.who}: ${best.point}`)] : []))),
        ],
        reputation: places => [...places].reverse().map(place => el('section', 'rw-row', el('h3', '', icon(KIND_ICON[place.kind]), el('span', '', place.with)),
            el('ul', 'rw-standing', ...Object.entries(place.standing).map(([who, value]) => {
                const fill = el('span', value < 0 ? 'rw-fill rw-cold' : 'rw-fill');
                fill.style.width = `${Math.abs(value) / 2}%`;
                return el('li', '', el('span', '', who), el('div', 'rw-track', fill), el('strong', value <= -20 ? 'rw-bad' : '', standingOf(value)));
            })), ...(place.why ? [el('p', 'rw-soft', place.why)] : []))),
        titles: titles => [...titles].reverse().map(({ who, name, why }) => el('section', 'rw-row', el('h3', '', el('span', '', name)), el('p', '', why), el('p', 'rw-soft', who))),
        lies: lies => [...lies].reverse().map(({ who, lie, heard, end }) => el('section', `rw-row${end ? ' rw-over' : ''}`, el('p', 'rw-lie', lie), el('p', 'rw-soft', `${who} told ${heard[0] ?? 'someone'}.${heard.length > 1 ? ` It reached ${names(heard.slice(1))}.` : ''}`), el('strong', end === 'exposed' ? 'rw-bad' : '', LIE_END[end]))),
        ruins: ruins => [...ruins].reverse().map(({ place, what, who, feeling, mended }) => el('section', `rw-row${mended ? ' rw-over' : ''}`, el('h3', '', el('span', '', place)), el('p', '', what), ...(feeling ? [el('p', '', feeling)] : []), el('p', 'rw-soft', `Because of ${names(who)}.${mended ? ' Rebuilt since.' : ''}`))),
        news: papers => [...papers].reverse().map(({ n, news }) => newsView(news, n)),
        episode: episodes => [...episodes].reverse().map(({ n, episode }) => episodeView(episode, n)),
        awards: sessions => [...sessions].reverse().map(({ n, awards }) => el('section', 'rw-row', el('h3', '', `Session ${n}`), awardsView(awards, faceOf))),
        // A diary is read from the front.
        diary: sessions => sessions.map(({ n, diary }) => el('section', 'rw-row', el('h3', '', `Session ${n}`), diaryView(diary))),
        lives: lives => [...lives].reverse().map(({ name, seen }) => el('section', 'rw-row', el('h3', '', el('span', '', name)), el('ul', '', ...seen.map(what => el('li', '', what))))),
    };
    // Oaths and letters are written on their pages, so those always have something to show.
    const isEmpty = ({ id, value }) => !['oaths', 'farewell'].includes(id) && (!value || (id === 'corruption' ? !value.offer && !value.people.length : id === 'wanted' ? !value.people.length : id === 'trials' ? !value.now && !value.past.length : Array.isArray(value) && !value.length));

    const tabs = el('nav', 'rw-tabs');
    tabs.setAttribute('aria-label', 'What to show');
    const view = el('div', 'rw-view');
    view.tabIndex = 0;
    const box = el('dialog', 'rr-picker rw-root', el('div', 'rr-picker-top', el('h2', '', 'World'), button('rr-icon', 'fa-xmark', 'Close', () => box.close())), el('div', 'rw-body', tabs, view));
    box.setAttribute('aria-label', 'World');
    box.addEventListener('close', () => box.remove());

    function draw() {
        if (!box.isConnected) return;
        const version = JSON.stringify([parts, page]);
        if (version === shown) return;
        shown = version;
        const part = parts.find(({ id }) => id === page) ?? parts[0];
        page = part.id;
        const held = tabs.contains(document.activeElement);
        tabs.replaceChildren(...Object.keys(PAGES).filter(id => parts.some(item => item.id === id)).map(id => {
            const [symbol, label] = PAGES[id];
            const node = button('rw-tab', symbol, label, () => {
                page = id;
                view.scrollTop = 0;
                draw();
            });
            node.setAttribute('aria-pressed', String(id === page));
            return node;
        }));
        const current = tabs.querySelector('[aria-pressed="true"]');
        if (held) current.focus();
        if (tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = current.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - current.offsetWidth) / 2;
        const { scrollTop } = view;
        const typing = view.contains(document.activeElement) && document.activeElement.matches('input') ? document.activeElement : null;
        view.replaceChildren(...(isEmpty(part) ? [el('p', 'rr-hint', PAGES[page][2])] : DRAW[page](part.value)));
        view.scrollTop = scrollTop;
        if (typing?.isConnected) typing.focus();
    }

    function open(id = page) {
        if (box.isConnected || !parts.length) return;
        page = parts.some(part => part.id === id) ? id : Object.keys(PAGES).find(key => parts.some(part => part.id === key));
        shown = '';
        parent.append(box);
        box.showModal();
        draw();
    }

    const bar = el('button', 'rw-bar');
    bar.type = 'button';
    bar.hidden = true;
    bar.addEventListener('click', () => open('doom'));

    const court = el('button', 'rw-bar rw-courtbar');
    court.type = 'button';
    court.hidden = true;
    court.addEventListener('click', () => open('trials'));

    const offer = el('button', 'rw-bar rw-courtbar');
    offer.type = 'button';
    offer.hidden = true;
    offer.addEventListener('click', () => open('corruption'));

    return {
        bar, court, offer,
        open: () => open(),
        update(next) {
            parts = next;
            const clock = parts.find(({ id }) => id === 'doom')?.value;
            const version = JSON.stringify(clock ?? null);
            if (version !== shownBar) {
                shownBar = version;
                bar.hidden = !clock;
                if (clock) {
                    bar.classList.toggle('rw-near', clock.struck || MIDNIGHT - clock.hour <= 3);
                    bar.replaceChildren(clockFace(clock.hour), el('strong', '', clock.name), el('span', '', hoursLeft(clock)));
                }
            }
            const trial = parts.find(({ id }) => id === 'trials')?.value?.now ?? null;
            const courtVersion = JSON.stringify(trial);
            if (courtVersion !== shownCourt) {
                shownCourt = courtVersion;
                court.hidden = !trial;
                if (trial) court.replaceChildren(icon('fa-scale-balanced'), el('strong', '', `The trial of ${trial.who}`), juryMeter(trial.meter));
            }
            const power = parts.find(({ id }) => id === 'corruption')?.value?.offer ?? null;
            const offerVersion = JSON.stringify(power);
            if (offerVersion !== shownOffer) {
                shownOffer = offerVersion;
                offer.hidden = !power;
                if (power) offer.replaceChildren(icon('fa-hand-sparkles'), el('strong', '', `${power.who} is offered ${power.name}`), el('span', '', power.who === youName ? 'Your answer' : ''));
            }
            if (!parts.length && box.isConnected) box.close();
            else draw();
        },
        close: () => { if (box.isConnected) box.close(); },
    };
}
