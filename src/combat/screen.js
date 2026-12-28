// Everything drawn on the fight screen. ui.js decides what happens on it.
import { showPicture, whenPainted } from '../pictures.js';
import { button, closeNow, el, icon } from '../dom.js';
import { STATUS, isUp, troopsLeft } from './engine.js';
import { levelName } from './levels.js';
import { createChat } from './chat.js';
import { playEffect } from './effects.js';
import { drawPortrait } from './figures.js';
import { saveCalm, startsCalm } from './motion.js';
import { createSpeaker, readVoice, recite, STALL_MS, voiceOf } from './voices.js';

const COMMANDS = [
    ['fight', 'fa-khanda', 'Fight'],
    ['act', 'fa-comment-dots', 'Act'],
    ['item', 'fa-flask', 'Item'],
    ['spare', 'fa-heart', 'Spare'],
    ['defend', 'fa-shield-halved', 'Defend'],
];
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const SIZES = { minion: 66, elite: 92, army: 124, boss: 136 };
const ARMY_FACES = 12;
const LETTER_MS = 22;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createScreen(source, onClose, { onLeave = null } = {}) {
    let calm = startsCalm();
    let scale = 1;
    let wide = 640;
    let high = 480;
    let stopTalking = null;
    let advance = null;
    let back = null;
    let drop = null;
    let group = null;
    const sprites = new Map();
    const panels = new Map();

    const root = el('dialog');
    root.id = 'reading_combat';
    root.setAttribute('aria-label', 'Combat');

    const motion = button('rc-tool', 'fa-wand-magic-sparkles', '', () => setCalm(!calm));
    function setCalm(value) {
        calm = value;
        saveCalm(calm);
        renderMotion();
    }
    function renderMotion() {
        root.classList.toggle('rc-calm', calm);
        motion.querySelector('span').textContent = calm ? 'Effects off' : 'Effects on';
        motion.setAttribute('aria-pressed', String(!calm));
    }
    renderMotion();

    const speaker = createSpeaker();
    const sound = button('rc-tool', 'fa-volume-high', '', () => {
        speaker.turn(!speaker.isOn());
        renderSound();
    });
    function renderSound() {
        const on = speaker.isOn();
        sound.querySelector('i').className = `fa-solid ${on ? 'fa-volume-high' : 'fa-volume-xmark'}`;
        sound.querySelector('span').textContent = on ? 'Enemy voices on' : 'Enemy voices off';
        sound.setAttribute('aria-pressed', String(on));
    }
    renderSound();

    const chat = createChat(root, source, { buttonClass: 'rc-tool', onLeave: () => focusGroup() });

    const tpValue = el('b');
    const tp = el('div', 'rc-tp', el('span', '', 'TP'), el('div', 'rc-tp-bar', el('i')), tpValue);
    const weather = el('div', 'rc-weather');
    const party = el('div', 'rc-party');
    const enemies = el('div', 'rc-enemies');
    const fx = el('div', 'rc-fx-layer');
    const arena = el('canvas', 'rc-arena');
    const stage = el('div', 'rc-stage',
        el('div', 'rc-grid'), weather, party, enemies, tp, arena, fx,
        el('div', 'rc-tools', chat.toggle, sound, motion, button('rc-tool', 'fa-xmark', 'Leave', () => (onLeave ? onLeave() : closeNow(root)))));
    const strip = el('div', 'rc-strip');
    const commands = el('div', 'rc-commands');
    const words = el('div', 'rc-words');
    words.setAttribute('aria-hidden', 'true');
    const spoken = el('p', 'rc-spoken');
    spoken.setAttribute('aria-live', 'polite');
    const menuBox = el('div', 'rc-menu');
    const bars = el('canvas', 'rc-bars');
    const box = el('div', 'rc-box', words, menuBox, bars, spoken);
    const frame = el('div', 'rc-frame', stage, strip, commands, box);
    const view = el('div', 'rc-view', frame);
    const cover = el('div', 'rc-cover');
    root.prepend(view, cover);
    commands.hidden = menuBox.hidden = bars.hidden = arena.hidden = true;

    // The game is drawn at a small fixed size and scaled up, so pixels stay chunky on every screen.
    function fit() {
        const { clientWidth: width, clientHeight: height } = view;
        if (!width || !height) return;
        // Opening the chat during a skill check only rescales the picture, so nothing jumps while aiming.
        const steady = !arena.hidden || !bars.hidden;
        if (!steady) {
            const tall = height > width * 1.25;
            wide = tall ? 400 : clamp(480 * width / height, 640, 853);
            high = tall ? clamp(400 * height / width, 600, 900) : 480;
            root.classList.toggle('rc-tall', tall);
        }
        scale = Math.min(width / wide, height / high);
        if (!steady) root.classList.toggle('rc-row', root.classList.contains('rc-tall') || scale < 1.1);
        Object.assign(frame.style, {
            width: `${wide}px`, height: `${high}px`, transform: `scale(${scale})`,
            left: `${(width - wide * scale) / 2}px`, top: `${(height - high * scale) / 2}px`,
        });
        arrange();
    }
    const watcher = new ResizeObserver(fit);
    watcher.observe(view);

    function arrange() {
        const room = enemies.clientHeight;
        party.style.setProperty('--size', `${clamp(party.clientHeight / Math.max(1, party.children.length) - 10, 34, 68)}px`);
        const crowd = [...enemies.children];
        const total = crowd.reduce((sum, node) => sum + SIZES[node.dataset.kind] + 14, 0);
        const columns = Math.ceil(total / room);
        const shrink = clamp(room * columns / (total + 40), 0.6, 1) * (columns > 2 ? 0.75 : 1) * (root.classList.contains('rc-tall') ? 0.8 : 1);
        crowd.forEach(node => node.style.setProperty('--size', `${SIZES[node.dataset.kind] * shrink}px`));
    }

    function picture(unit) {
        const image = el('img');
        image.alt = '';
        const draw = async () => {
            image.className = 'rc-pixel';
            const figure = await drawPortrait(unit.shape ?? 'human', unit.color);
            if (image.className === 'rc-pixel') image.src = figure;
        };
        showPicture(image, unit, draw);
        whenPainted(unit, painted => {
            image.className = '';
            showPicture(image, painted, draw);
        });
        return image;
    }

    function addSprite(unit) {
        const army = unit.kind === 'army';
        // A found picture is spread over the whole army, and goes dark piece by piece as troops fall.
        const faces = army && unit.avatar ? [picture(unit), ...Array.from({ length: ARMY_FACES }, () => el('i', 'rc-troop'))] : Array.from({ length: army ? ARMY_FACES : 1 }, () => picture(unit));
        const node = el('div', `rc-sprite rc-${unit.kind}`, el('div', 'rc-figure', ...faces), el('div', 'rc-statuses'));
        if (unit.level) node.append(el('span', 'rc-level', `LV ${levelName(unit.level)}`));
        node.dataset.kind = unit.kind;
        (unit.side === 'enemy' ? enemies : party).append(node);
        sprites.set(unit.id, { node, color: unit.color });
        if (unit.side === 'party') {
            const panel = el('div', 'rc-panel', picture(unit), el('strong', '', unit.name), el('span', 'rc-hp-label', 'HP'), el('b'), el('span', 'rc-hp-bar', el('i')));
            strip.append(panel);
            panels.set(unit.id, panel);
        }
        if (!calm) node.animate([{ opacity: 0, translate: `${unit.side === 'enemy' ? 80 : -80}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 400, easing: 'steps(8)' });
    }

    // For an enemy whose picture arrived after it was drawn.
    function repaint(unit) {
        const old = sprites.get(unit.id)?.node;
        if (!old) return;
        addSprite(unit);
        old.replaceWith(sprites.get(unit.id).node);
    }

    function render(state, shownTp = state.tp) {
        const everyone = [...state.party, ...state.enemies];
        const current = new Set(everyone.map(unit => unit.id));
        for (const [id, { node }] of sprites) {
            if (current.has(id)) continue;
            node.remove();
            sprites.delete(id);
            panels.get(id)?.remove();
            panels.delete(id);
        }
        for (const unit of everyone) {
            if (!sprites.has(unit.id)) addSprite(unit);
            const sprite = sprites.get(unit.id);
            const { node } = sprite;
            if (sprite.color !== unit.color) {
                sprite.color = unit.color;
                if (!unit.avatar) node.querySelectorAll('img').forEach(image => image.replaceWith(picture(unit)));
            }
            node.style.setProperty('--unit', unit.color);
            node.classList.toggle('rc-down', unit.hp === 0);
            node.classList.toggle('rc-spared', Boolean(unit.spared));
            node.classList.toggle('rc-ready', unit.side === 'enemy' && isUp(unit) && unit.mercy >= 100);
            node.querySelector('.rc-statuses').replaceChildren(...unit.statuses.map(({ type }) => {
                const badge = icon(STATUS[type].icon);
                badge.classList.add(`rc-is-${type}`);
                badge.title = STATUS[type].label;
                return badge;
            }));
            if (unit.kind === 'army') {
                const standing = Math.ceil(ARMY_FACES * unit.hp / unit.maxHp);
                node.querySelectorAll(unit.avatar ? '.rc-troop' : 'img').forEach((face, index) => face.classList.toggle('rc-fallen', index >= standing));
            }
            const panel = panels.get(unit.id);
            if (!panel) continue;
            panel.style.setProperty('--unit', unit.color);
            panel.style.setProperty('--hp', unit.hp / unit.maxHp);
            panel.classList.toggle('rc-low', unit.hp < unit.maxHp * 0.3);
            panel.querySelector('b').textContent = unit.hp ? `${unit.hp}/${unit.maxHp}` : 'DOWN';
        }
        tp.style.setProperty('--tp', shownTp / 100);
        tpValue.textContent = shownTp >= 100 ? 'MAX' : `${shownTp}%`;
        weather.dataset.kind = state.look.weather;
        const foe = state.enemies.find(unit => unit.kind === 'boss' && isUp(unit)) ?? state.enemies.find(isUp);
        if (foe) root.style.setProperty('--rc-accent', foe.color);
        arrange();
    }

    function reset() {
        sprites.forEach(({ node }) => node.remove());
        panels.forEach(panel => panel.remove());
        sprites.clear();
        panels.clear();
        fx.replaceChildren();
    }

    function only(part) {
        const aimed = !bars.hidden && part !== bars;
        for (const item of [words, menuBox, bars]) item.hidden = item !== part;
        if (aimed) fit();
    }

    // Types the lines out. Resolves after a short pause, or as soon as the player presses on. The pause starts once "until" is done.
    function say(lines, pause = 900, until = null) {
        // The line before has to end completely, or its timers would cut this one off.
        stopTalking?.();
        only(words);
        const text = lines.filter(Boolean).map(line => `* ${line}`).join('\n');
        spoken.textContent = text;
        words.style.fontSize = '';
        words.textContent = text;
        for (let size = 24; size >= 16 && words.scrollHeight > words.clientHeight; size -= 2) words.style.fontSize = `${size}px`;
        words.textContent = '';
        return new Promise(resolve => {
            let shown = 0;
            let typing = 0;
            let timer = 0;
            let over = false;
            const done = () => {
                over = true;
                clearInterval(typing);
                clearTimeout(timer);
                advance = stopTalking = null;
                resolve();
            };
            const typed = () => {
                clearInterval(typing);
                words.textContent = text;
                words.scrollTop = words.scrollHeight;
                advance = done;
                Promise.resolve(until).then(() => { if (!over) timer = setTimeout(done, pause); });
            };
            stopTalking = done;
            advance = typed;
            if (calm || !text) {
                typed();
                return;
            }
            let last = performance.now();
            typing = setInterval(() => {
                // Browsers slow this down in a window nobody can see, so after a long gap the missed letters follow at once.
                const gap = performance.now() - last;
                last += gap;
                shown += gap > STALL_MS ? Math.floor(gap / LETTER_MS) : 1;
                words.textContent = text.slice(0, shown);
                words.scrollTop = words.scrollHeight;
                if (shown >= text.length) typed();
            }, LETTER_MS);
        });
    }

    function focusGroup() {
        (group?.items.find(item => !item.disabled) ?? group?.items[0])?.focus({ preventScroll: true });
    }

    function focusOn(items, columns) {
        group = { items, columns };
        if (!chat.hasFocus()) focusGroup();
    }

    function light(unit) {
        sprites.forEach(({ node }, id) => node.classList.toggle('rc-aimed', id === unit?.id));
    }

    // Resolves with the command's name, or null when the player steps back.
    function command(unit, canGoBack) {
        return new Promise(resolve => {
            const finish = value => {
                commands.hidden = true;
                back = drop = group = null;
                panels.forEach(panel => panel.classList.remove('rc-active'));
                resolve(value);
            };
            const panel = panels.get(unit.id);
            panel.classList.add('rc-active');
            commands.style.setProperty('--unit', unit.color);
            commands.style.setProperty('--left', `${panel.offsetLeft}px`);
            commands.style.setProperty('--width', `${panel.offsetWidth}px`);
            commands.replaceChildren(...COMMANDS.map(([id, iconName, label]) => button('rc-command', iconName, label, () => finish(id))));
            commands.hidden = false;
            back = canGoBack ? () => finish(null) : null;
            drop = () => finish(null);
            focusOn([...commands.children], COMMANDS.length);
        });
    }

    function meter(kind, value, label) {
        const node = el('span', `rc-meter rc-meter-${kind}`, el('i'), el('b', '', label));
        node.style.setProperty('--value', value);
        return node;
    }

    // Each option is { label, value, note, side, unit, disabled }. Resolves with a value, or null for back. "prompt" shows where an option has no note.
    function menu(options, { columns = 2, prompt = '', canGoBack = true } = {}) {
        return new Promise(resolve => {
            const finish = value => {
                back = drop = group = null;
                light(null);
                menuBox.hidden = true;
                resolve(value);
            };
            const note = el('p', 'rc-note', prompt);
            const items = options.map(option => {
                const { unit } = option;
                const node = el('button', 'rc-option', el('span', '', option.label));
                node.type = 'button';
                node.disabled = Boolean(option.disabled);
                if (option.side) node.append(el('small', '', option.side));
                if (unit) {
                    const health = unit.kind === 'army' ? `${troopsLeft(unit)} left` : `${Math.ceil(unit.hp / unit.maxHp * 100)}%`;
                    node.append(meter('hp', unit.hp / unit.maxHp, health));
                    if (unit.side === 'enemy') node.append(meter('mercy', unit.mercy / 100, `${unit.mercy}%`));
                    node.classList.toggle('rc-sparable', unit.side === 'enemy' && unit.mercy >= 100);
                }
                const aim = () => {
                    note.textContent = option.note ?? prompt;
                    light(unit);
                };
                node.addEventListener('focus', aim);
                node.addEventListener('pointerenter', aim);
                node.addEventListener('click', () => finish(option.value));
                return node;
            });
            const list = el('div', 'rc-options', ...items);
            list.style.setProperty('--columns', columns);
            const side = el('div', 'rc-side', note, ...(canGoBack ? [button('rc-back', 'fa-arrow-left', 'Back', () => finish(null))] : []));
            menuBox.replaceChildren(list, side);
            only(menuBox);
            drop = () => finish(null);
            back = canGoBack ? drop : null;
            focusOn(items, columns);
        });
    }

    function ask(label) {
        return new Promise(resolve => {
            const finish = value => {
                back = drop = null;
                menuBox.hidden = true;
                resolve(value);
            };
            const input = el('input');
            input.maxLength = 200;
            input.placeholder = label;
            input.setAttribute('aria-label', label);
            const send = button('rc-back', 'fa-check', 'Do it', () => {});
            send.type = 'submit';
            const form = el('form', 'rc-write', input, send, button('rc-back', 'fa-arrow-left', 'Back', () => finish(null)));
            form.addEventListener('submit', event => {
                event.preventDefault();
                if (input.value.trim()) finish(input.value.trim());
            });
            menuBox.replaceChildren(form);
            only(menuBox);
            back = drop = () => finish(null);
            group = null;
            input.focus();
        });
    }

    function locate(unit) {
        const spot = sprites.get(unit.id).node.querySelector('.rc-figure').getBoundingClientRect();
        const base = stage.getBoundingClientRect();
        return {
            x: (spot.left - base.left + spot.width / 2) / scale, y: (spot.top - base.top + spot.height / 2) / scale,
            size: Math.min(spot.width, spot.height) / scale,
        };
    }

    function float(unit, text, kind) {
        const { x, y } = locate(unit);
        const node = el('span', `rc-float rc-float-${kind}`, text);
        node.style.left = `${x}px`;
        node.style.top = `${y + fx.querySelectorAll('.rc-float').length % 3 * 14}px`;
        fx.append(node);
        setTimeout(() => node.remove(), 1100);
    }

    function recoil(unit, hard) {
        if (calm) return;
        const push = hard ? 10 : 6;
        sprites.get(unit.id).node.animate([
            { translate: '0 0', filter: 'brightness(3)' }, { translate: `${push}px 0` }, { translate: `${-push}px 0`, filter: 'brightness(1.6)' }, { translate: '0 0', filter: 'none' },
        ], { duration: 360 });
        panels.get(unit.id)?.animate([{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], { duration: 240 });
    }

    function step(unit) {
        if (calm) return;
        sprites.get(unit.id).node.animate([{ translate: '0 0' }, { translate: `${unit.side === 'party' ? 18 : -18}px 0` }, { translate: '0 0' }], { duration: 380, easing: 'steps(6)' });
    }

    function effect(actor, move, targets, custom) {
        if (calm || !move.effect) return Promise.resolve();
        return playEffect(fx, move.effect, custom, { from: locate(actor), targets: targets.map(locate), color: actor.color });
    }

    function bubble(unit, text) {
        const { x, y, size } = locate(unit);
        // The whole line is there from the start, so the bubble keeps its size while it fills.
        const said = el('span');
        const unsaid = el('span', 'rc-unsaid', text);
        const node = el('p', 'rc-bubble', said, unsaid);
        node.style.right = `${stage.clientWidth - x + size / 2 + 14}px`;
        const gap = x - size / 2 - 14 - (party.offsetLeft + party.offsetWidth) - 8;
        if (gap < 190) node.style.maxWidth = `${Math.max(84, gap)}px`;
        node.style.top = `${clamp(y, 40, stage.clientHeight - 40)}px`;
        fx.append(node);
        const show = part => {
            said.textContent = part;
            unsaid.textContent = text.slice(part.length);
        };
        if (calm) show(text);
        return { node, show: calm ? () => {} : show };
    }

    // Enemies speak one after another, each in their own voice. "done" resolves after the last one, "end" clears the bubbles.
    function speak(lines) {
        const nodes = [];
        let over = false;
        const run = async () => {
            for (const { unit, text, voice: named } of lines) {
                if (over) return;
                const voice = named ? readVoice(named, unit.name) : voiceOf(unit);
                const { node, show } = bubble(unit, text);
                nodes.push(node);
                await recite(text, { show, blip: () => speaker.blip(voice), isOver: () => over });
            }
        };
        return {
            done: run(),
            end() {
                over = true;
                nodes.forEach(node => node.remove());
            },
        };
    }

    // Dims everyone the coming attacks are not aimed at.
    function threaten(ids) {
        for (const list of [sprites, panels]) {
            list.forEach((item, id) => (item.node ?? item).classList.toggle('rc-dim', Boolean(ids) && panels.has(id) && !ids.has(id)));
        }
        root.classList.toggle('rc-dodging', Boolean(ids));
        arena.hidden = !ids;
        if (ids) chat.release();
        else fit();
        arena.width = stage.clientWidth;
        arena.height = stage.clientHeight;
    }

    function openBars() {
        chat.release();
        only(bars);
        bars.width = box.clientWidth;
        bars.height = box.clientHeight;
        return bars;
    }

    function showCover(heading, text, ...actions) {
        cover.replaceChildren(el('div', 'rc-cover-box', el('h2', '', heading), el('p', '', text), el('div', 'rc-cover-actions', ...actions)));
        cover.hidden = false;
        if (!chat.hasFocus()) actions[0]?.focus();
    }

    root.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.target.closest('.rk-chat')) return;
        const writing = event.target.tagName === 'INPUT';
        const key = event.key.toLowerCase();
        if (!writing && key === 'x') back?.();
        if (writing) return;
        const move = ARROWS[event.key];
        if (move && group) {
            event.preventDefault();
            const at = group.items.indexOf(document.activeElement);
            const next = group.items[at < 0 ? 0 : at + move[0] + move[1] * group.columns];
            next?.focus();
        } else if (key === 'z' && !event.repeat) {
            if (document.activeElement?.matches('#reading_combat button')) document.activeElement.click();
            else advance?.();
        } else if (['enter', ' '].includes(key) && !event.repeat && !document.activeElement?.matches('button')) {
            advance?.();
        }
    });
    // Without a keyboard, tapping the party strip is the way back to the previous character.
    strip.addEventListener('click', () => { if (!commands.hidden) back?.(); });
    box.addEventListener('click', event => {
        if (!event.target.closest('button, input') && !words.hidden) advance?.();
    });
    // Escape steps back out of a choice instead of throwing the whole fight away.
    root.addEventListener('cancel', event => {
        event.preventDefault();
        back?.();
    });
    root.addEventListener('close', () => {
        stopTalking?.();
        watcher.disconnect();
        speaker.close();
        root.remove();
        onClose();
    }, { once: true });

    return {
        root, arena, chat, say, command, menu, ask, render, repaint, reset, locate, float, recoil, step, effect, speak, threaten, openBars, showCover,
        hideCover: () => { cover.hidden = true; },
        isCovered: () => !cover.hidden,
        close: () => closeNow(root),
        // Ends the text that is being typed.
        hurry: () => stopTalking?.(),
        // Closes an open menu as if the player stepped back.
        cancel: () => drop?.(),
        isWriting: () => !menuBox.hidden && Boolean(menuBox.querySelector('input')?.value.trim()),
        isCalm: () => calm,
        setCalm,
        face: unit => sprites.get(unit.id).node.querySelector('img'),
        open() {
            document.body.append(root);
            root.showModal();
            fit();
        },
    };
}
