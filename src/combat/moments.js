// A question in the middle of a fight: everyone who is asked gets a few seconds to choose, to mash a button together, or to sneak up on someone.
// The rules raise one with "ask" (see rules.js). Only the host settles it, and whoever does not answer in time simply has no say.
import { button, el } from '../dom.js';
import { cleanWords } from '../net/clean.js';
import { list, text, whole } from '../reply.js';

const MAX_WORDS = 160;
const MAX_OPTIONS = 5;
// Several fingers or keys may press at once. Beyond this many presses in a second it is something else.
const FASTEST = 30;
// Someone pressing through text should not answer by accident.
const LOCKED_MS = 700;
// Messages from friends travel, and their question opens a little later.
const PATIENCE_MS = 2500;
const TELL_MS = 300;
// How long the AI may take to write something the fight is waiting for.
const PREPARE_MS = 25000;
const ARRIVE_MS = 6000;
const KINDS = ['choice', 'mash', 'sneak'];
// A finger needs this long to let go once they look.
const GRACE_MS = 220;
const STEP_MS = 50;
const ARROWS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

const part = (value, min, max, fallback) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

export function readMoment(raw) {
    const moment = {
        id: whole(raw?.id, 1, 99999, 0), kind: KINDS.includes(raw?.kind) ? raw.kind : 'choice', title: text(raw?.title, 80), text: text(raw?.text, 400), color: /^#[0-9a-f]{6}$/i.test(raw?.color) ? raw.color : '',
        seconds: whole(raw?.seconds, 2, 40, 10), canWrite: raw?.canWrite === true, isSlow: raw?.isSlow === true, asked: list(raw?.asked).slice(0, 12).map(id => text(id, 40)), waiting: text(raw?.waiting, 120),
        options: list(raw?.options).slice(0, MAX_OPTIONS).map(option => ({ id: text(option?.id, 20), label: text(option?.label, 120) })).filter(option => option.id && option.label),
        looks: list(raw?.looks).slice(0, 8).map(look => ({ from: part(look?.[0], 0, 40, 0), to: part(look?.[1], 0, 40, 0) })).filter(({ from, to }) => to > from),
        warn: part(raw?.warn, 0, 3, 0.5), hold: part(raw?.hold, 1, 30, 5),
    };
    return moment.id && moment.title ? moment : null;
}

// The sneaking game: a button to hold, and eyes that open now and then. "onAnswer" gets { count (percent of the way), isCaught, isDone }.
function sneakPart({ looks, warn, hold }, { body, status, isAsked, isLocked, onAnswer }) {
    const eyes = el('p', 'rq-eyes');
    const way = el('i', 'rq-meter-fill');
    const go = button('rq-mash rq-hold', 'fa-shoe-prints', 'Hold to sneak', () => {});
    body.append(eyes, ...(isAsked ? [el('div', 'rq-meter rq-way', way), go] : []));
    const started = performance.now();
    let before = started;
    let done = 0;
    let held = false;
    let over = !isAsked;
    let told = 0;

    function finish(isCaught) {
        over = true;
        held = false;
        go.disabled = true;
        go.classList.remove('rq-held');
        status.textContent = isCaught ? 'They saw you!' : done >= hold ? 'You made it. Stay still...' : 'Time is up.';
        onAnswer({ count: Math.floor(100 * done / hold), isCaught, isDone: true });
    }

    function tick() {
        const now = performance.now();
        const at = (now - started) / 1000;
        const step = Math.min(0.2, (now - before) / 1000);
        before = now;
        const look = looks.find(({ from, to }) => at >= from - warn && at < to);
        const isOpen = Boolean(look && at >= look.from);
        eyes.dataset.state = isOpen ? 'open' : look ? 'warn' : 'shut';
        eyes.textContent = isOpen ? 'They are looking!' : look ? 'They are about to look...' : 'They are not looking.';
        if (over || !held) return;
        if (isOpen && at > look.from + GRACE_MS / 1000) {
            finish(true);
            return;
        }
        if (!isOpen) done = Math.min(hold, done + step);
        way.style.setProperty('--rq-share', done / hold);
        if (done >= hold) finish(false);
        else if (now - told > TELL_MS) {
            told = now;
            onAnswer({ count: Math.floor(100 * done / hold), isCaught: false, isDone: false });
        }
    }

    const set = on => {
        held = on && !over && !isLocked();
        go.classList.toggle('rq-held', held);
    };
    go.addEventListener('pointerdown', event => {
        set(true);
        // Without this, sliding off the button would never let go.
        go.setPointerCapture?.(event.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) go.addEventListener(type, () => set(false));
    go.addEventListener('contextmenu', event => event.preventDefault());
    const timer = setInterval(tick, STEP_MS);
    tick();
    return { set, end: () => { if (!over) finish(false); }, close: () => clearInterval(timer) };
}

// Draws the question over the fight. "onAnswer" gets { option }, { words }, or how far someone is while mashing or sneaking.
export function showMoment(root, moment, { youId, onAnswer }) {
    const isAsked = moment.asked.includes(youId);
    const opened = performance.now();
    let answered = false;
    let count = 0;
    let told = 0;
    const isLocked = () => performance.now() - opened < LOCKED_MS;

    const time = el('i', 'rq-time');
    time.style.animationDuration = `${moment.seconds}s`;
    const status = el('p', 'rq-status');
    status.setAttribute('role', 'status');
    const body = el('div', 'rq-body');
    const box = el('section', 'rq-box', el('h2', '', moment.title), el('p', 'rq-text', moment.text), body, status, el('div', 'rq-clock', time));
    const node = el('div', `rq-moment rq-is-${moment.kind}${moment.isSlow ? ' rq-slowed' : ''}`, box);
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', moment.title);
    if (moment.color) node.style.setProperty('--rq-color', moment.color);

    function answer(value) {
        if (answered || isLocked()) return;
        answered = true;
        body.replaceChildren();
        status.textContent = moment.asked.length > 1 ? 'Waiting for the others...' : '';
        onAnswer(value);
    }

    const meter = el('i', 'rq-meter-fill');
    function press() {
        if (answered || isLocked()) return;
        count = Math.min(count + 1, Math.ceil(FASTEST * (performance.now() - opened) / 1000));
        const now = performance.now();
        if (now - told < TELL_MS) return;
        told = now;
        onAnswer({ count, isDone: false });
    }

    let sneak = null;
    if (moment.kind === 'sneak') {
        sneak = sneakPart(moment, { body, status, isAsked, isLocked, onAnswer });
    } else if (moment.kind === 'mash') {
        body.append(el('div', 'rq-meter', meter));
        if (isAsked) {
            const mash = button('rq-mash', 'fa-burst', 'Mash!', event => { if (!event.detail) press(); });
            mash.addEventListener('pointerdown', press);
            body.append(mash);
        }
    } else if (isAsked) {
        body.append(...moment.options.map(({ id, label }) => {
            const choice = el('button', 'rq-option', label);
            choice.type = 'button';
            choice.addEventListener('click', () => answer({ option: id }));
            return choice;
        }));
        if (moment.canWrite) {
            const input = el('input');
            input.maxLength = MAX_WORDS;
            input.placeholder = 'Or say it in your own words...';
            input.setAttribute('aria-label', 'Your own words');
            const say = button('rq-option', 'fa-paper-plane', 'Say it', () => {});
            say.type = 'submit';
            const form = el('form', 'rq-form', input, say);
            form.addEventListener('submit', event => {
                event.preventDefault();
                if (input.value.trim()) answer({ words: input.value.trim() });
            });
            body.append(form);
        }
    }
    if (!isAsked) status.textContent = moment.waiting || 'Your friends are deciding...';

    node.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.target.tagName === 'INPUT') return;
        const key = event.key.toLowerCase();
        if (sneak) {
            if (!['z', ' ', 'enter'].includes(key)) return;
            event.preventDefault();
            if (!event.repeat) sneak.set(true);
            return;
        }
        if (moment.kind === 'mash') {
            // Any letter counts, so both hands can take part.
            if ((key.length > 1 && key !== 'enter') || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            if (!event.repeat) press();
            return;
        }
        if (key === 'z' && !event.repeat && document.activeElement?.matches('.rq-option')) document.activeElement.click();
        const step = ARROWS[event.key];
        if (!step) return;
        event.preventDefault();
        const items = [...body.querySelectorAll('.rq-option, input')];
        items[(items.indexOf(document.activeElement) + step + items.length) % items.length]?.focus();
    });

    node.addEventListener('keyup', event => {
        event.stopPropagation();
        if (sneak && ['z', ' ', 'enter'].includes(event.key.toLowerCase())) sneak.set(false);
    });

    const before = document.activeElement;
    node.tabIndex = -1;
    root.append(node);
    // A half-written chat message keeps the keys.
    if (isAsked && !document.activeElement?.closest('.rk-chat input')?.value) (body.querySelector('button') ?? node).focus({ preventScroll: true });
    const timer = setTimeout(() => {
        if (moment.kind === 'mash' && isAsked && !answered) {
            answered = true;
            onAnswer({ count, isDone: true });
        }
        sneak?.end();
        body.querySelectorAll('button, input').forEach(item => { item.disabled = true; });
    }, moment.seconds * 1000);

    return {
        // How far the whole group has pushed, from 0 to 1. Half is the middle of the struggle.
        push: share => meter.style.setProperty('--rq-share', Math.min(1, Math.max(0, share))),
        close() {
            clearTimeout(timer);
            sneak?.close();
            const hadFocus = node.contains(document.activeElement);
            node.remove();
            if (hadFocus && before?.isConnected) before.focus({ preventScroll: true });
        },
    };
}

// The host's side. "run" shows the question to everyone, waits for the answers and hands them to whoever asked.
// With "prepare(source)" nobody is asked anything: the fight waits until the AI wrote something, and "settle" gets it as "made", or null.
export function createMoments({ screen, table, youId, source = {}, signal }) {
    let last = 0;

    async function wait(prepare, waiting) {
        const node = el('div', 'rq-moment', el('section', 'rq-box', el('p', 'rq-text', waiting)));
        screen.root.append(node);
        const late = new Promise(resolve => {
            setTimeout(resolve, PREPARE_MS, null);
            signal.addEventListener('abort', () => resolve(null), { once: true });
        });
        try {
            return await Promise.race([prepare(source), late]) ?? null;
        } catch (error) {
            console.warn('[Reading Room] The AI could not prepare a part of the fight', error);
            return null;
        } finally {
            node.remove();
        }
    }

    // A question at the very start can come before the friends' screens are open.
    async function arrive(ids) {
        const late = new AbortController();
        const giveUp = () => late.abort();
        const timer = setTimeout(giveUp, ARRIVE_MS);
        signal.addEventListener('abort', giveUp);
        await table.until(() => !ids.some(table.isComing), late.signal);
        clearTimeout(timer);
        signal.removeEventListener('abort', giveUp);
    }

    async function run({ moment, settle, prepare = null, waiting = 'Looking for a way...' }) {
        if (prepare) {
            const made = await wait(prepare, waiting);
            if (!signal.aborted) settle({ made });
            return;
        }
        if (table) await arrive(moment.asked);
        if (signal.aborted) return;
        const asked = moment.asked.filter(id => (table ? table.isHere(id) : id === youId));
        const answers = new Map();
        const caught = new Set();
        const counts = new Map();
        const total = () => asked.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);
        const share = () => (asked.length ? Math.min(1, total() / (asked.length * (moment.need ?? 1)) / 2) : 0);
        if (asked.length) {
            last += 1;
            const packed = readMoment({ ...moment, asked, id: last });
            const late = new AbortController();
            const giveUp = () => late.abort();
            const timer = setTimeout(giveUp, moment.seconds * 1000 + (table ? PATIENCE_MS : 100));
            signal.addEventListener('abort', giveUp);
            let told = 0;
            let wake = () => {};

            function take(id, value) {
                if (!asked.includes(id) || answers.has(id)) return;
                if (moment.kind === 'mash') {
                    counts.set(id, Math.max(counts.get(id) ?? 0, whole(value?.count, 0, Math.ceil(moment.seconds * FASTEST), 0)));
                    view.push(share());
                    if (performance.now() - told > TELL_MS) {
                        told = performance.now();
                        table?.send('pushed', { id: packed.id, share: share() });
                    }
                    if (value?.isDone) answers.set(id, {});
                } else if (moment.kind === 'sneak') {
                    counts.set(id, Math.max(counts.get(id) ?? 0, whole(value?.count, 0, 100, 0)));
                    if (value?.isCaught === true) caught.add(id);
                    if (value?.isDone) answers.set(id, { count: counts.get(id) });
                } else {
                    const words = moment.canWrite ? cleanWords(value?.words, MAX_WORDS).replace(/\s+/g, ' ') : '';
                    const option = packed.options.find(item => item.id === value?.option)?.id ?? '';
                    if (words || option) answers.set(id, { words, option });
                }
                table?.changed();
                wake();
            }

            // Once someone is seen, there is nothing left to wait for.
            const isDone = () => caught.size > 0 || asked.every(id => answers.has(id) || (table && !table.isHere(id)));
            table?.send('moment', packed);
            const stop = table?.on('reply', (id, value) => { if (value?.id === packed.id) take(id, value); });
            const view = showMoment(screen.root, packed, { youId, onAnswer: value => take(youId, value) });
            await (table ? table.until(isDone, late.signal) : new Promise(resolve => {
                wake = () => { if (isDone()) resolve(); };
                late.signal.addEventListener('abort', resolve);
            }));
            clearTimeout(timer);
            signal.removeEventListener('abort', giveUp);
            stop?.();
            view.close();
            table?.send('settled', { id: packed.id });
        }
        if (!signal.aborted) settle({ asked, answers, share: share(), caught: [...caught] });
    }

    return { run };
}

// A friend's side. "show" stays open until the host settles the question or moves on.
export function createMomentView({ root, youId, send, signal }) {
    const settled = new Set();
    let open = null;

    const close = () => open?.end();

    function show(raw) {
        const moment = readMoment(raw);
        if (!moment || settled.has(moment.id)) return null;
        return new Promise(resolve => {
            const view = showMoment(root, moment, { youId, onAnswer: value => send('reply', { ...value, id: moment.id }) });
            open = {
                id: moment.id, view,
                end() {
                    open = null;
                    signal.removeEventListener('abort', close);
                    view.close();
                    resolve();
                },
            };
            signal.addEventListener('abort', close);
        });
    }

    return {
        show, close,
        settled(value) {
            const id = whole(value?.id, 1, 99999, 0);
            settled.add(id);
            if (open?.id === id) close();
        },
        pushed(value) {
            const share = Number(value?.share);
            if (open?.id === value?.id && Number.isFinite(share)) open.view.push(share);
        },
    };
}

// What most of them chose. "tie" decides when there is no majority.
export function mostChosen(answers, tie = '') {
    const votes = new Map();
    answers.forEach(({ option }) => { if (option) votes.set(option, (votes.get(option) ?? 0) + 1); });
    const most = Math.max(0, ...votes.values());
    const best = [...votes].filter(([, count]) => count === most).map(([option]) => option);
    return best.length === 1 ? best[0] : tie;
}
