// Everything drawn on the screen of a turn-based fight. ui.js decides what happens on it at the host, watch.js at a friend.
import { button, closeNow, el, icon } from '../../dom.js';
import { showPicture, whenPainted } from '../../pictures.js';
import { createChat } from '../chat.js';
import { backdropFrame, playEffect } from '../effects.js';
import { levelName } from '../levels.js';
import { saveCalm, startsCalm } from '../motion.js';
import { joinNames, teamGroups, teamMove } from '../team.js';
import { DEFEND, describe, isStunned, STATUS, troopsLeft, usable } from './engine.js';
import { drawFigure } from './figures.js';

const TABS = [['attack', 'fa-hand-fist', 'Attack'], ['skill', 'fa-star', 'Skill'], ['team', 'fa-people-group', 'Team'], ['item', 'fa-flask', 'Item'], ['defend', 'fa-shield-halved', 'Defend']];
const KIND_ICON = { attack: 'fa-burst', heal: 'fa-heart', buff: 'fa-arrow-up', guard: 'fa-shield-halved', bluff: 'fa-comment', flee: 'fa-person-running' };
// Moves that come from an idea are shown with the skills.
const tabOf = ({ slot }) => (['limit', 'bluff', 'flee'].includes(slot) ? 'skill' : slot);
const ARMY_FIGURES = 15;
// Stands in for someone who only looks on.
const WATCHER = { hp: 0, gone: true, moves: [], statuses: [] };

export const downText = player => (player.gone ? 'You are out, but your friends fight on.' : 'You are down. An ally can still revive you.');

function figure(unit) {
    const node = el('span', 'rc-figure');
    fillFigure(node, unit);
    whenPainted(unit, painted => fillFigure(node, { ...unit, ...painted }));
    return node;
}

function fillFigure(node, unit) {
    const copies = unit.kind === 'army' ? ARMY_FIGURES : 1;
    const draw = () => {
        node.innerHTML = drawFigure(unit.shape ?? 'human').repeat(copies);
    };
    if (!unit.avatar) {
        draw();
        return;
    }
    const image = el('img');
    image.alt = '';
    node.replaceChildren(image);
    // A found picture is spread over the whole army, and goes dark piece by piece as troops fall.
    if (copies > 1) {
        node.classList.add('rc-mural');
        node.append(...Array.from({ length: copies }, () => el('i', 'rc-troop')));
    }
    showPicture(image, unit, () => {
        node.classList.remove('rc-mural');
        draw();
    });
}

export function createClassicScreen(source, { onClose, onLeave = null }) {
    let calm = startsCalm();
    const units = new Map();
    let state = null;
    let tab = 'attack';
    let chosen = null;
    let enemyId = '';
    let allyId = source.youId;
    // "pick" while the player chooses, "hold" while they wait or answer someone, "play" while the round plays out.
    let phase = 'play';
    let said = '';
    let note = '';
    let held = [];
    let free = null;
    let onTurn = () => {};
    let onWrite = () => {};
    let closed = false;
    let fast = false;
    let skip = null;
    let backdrop = '';

    const root = el('dialog');
    root.id = 'reading_classic';
    root.setAttribute('aria-label', 'Combat');

    const scenery = el('div', 'rc-scenery');
    const weather = el('div', 'rc-weather');
    const fx = el('div', 'rc-fx-layer');
    const title = el('h1');
    const place = el('p');
    const round = el('span', 'rc-round');
    const speed = button('rc-small', 'fa-forward', 'Speed 1x', () => {
        fast = !fast;
        speed.querySelector('span').textContent = fast ? 'Speed 2x' : 'Speed 1x';
        speed.setAttribute('aria-pressed', String(fast));
    });
    const motion = button('rc-small', 'fa-wand-magic-sparkles', '', () => setCalm(!calm));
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
    const goAway = () => (onLeave ? onLeave() : closeNow(root));
    const leave = button('rc-small', 'fa-xmark', 'Leave', goAway);
    const chat = createChat(root, source, { buttonClass: 'rc-small', onLeave: () => chat.toggle.focus() });
    const enemies = el('div', 'rc-enemies');
    const banner = el('p', 'rc-banner');
    const party = el('div', 'rc-party');
    const story = el('p', 'rc-story');
    story.setAttribute('aria-live', 'polite');
    const tabs = el('div', 'rc-tabs');
    const moves = el('div', 'rc-moves');
    const log = el('div', 'rc-log');
    log.tabIndex = 0;
    log.setAttribute('aria-label', 'Combat log');
    const hint = el('p', 'rc-hint');
    hint.setAttribute('role', 'status');
    const act = button('rc-act', 'fa-check', 'End turn', () => {
        const player = you();
        onTurn(player.hp > 0 ? { move: chosen, members: chosen.members, targetId: chosen.target === 'ally' ? allyId : enemyId } : null);
    });
    const answers = el('div', 'rc-answers');

    const input = el('input');
    input.maxLength = 200;
    input.placeholder = 'Write your own attack...';
    input.setAttribute('aria-label', 'Write your own attack');
    const send = button('rc-small', 'fa-paper-plane', 'Use', () => {});
    send.type = 'submit';
    const form = el('form', 'rc-custom', input, send);
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (phase === 'pick' && input.value.trim()) onWrite(input.value.trim());
    });

    const shell = el('div', 'rc-shell',
        el('header', 'rc-header', el('div', '', title, place), round, chat.toggle, motion, speed, leave),
        el('section', 'rc-stage', enemies, banner),
        party, story,
        el('div', 'rc-bottom',
            el('section', 'rc-panel', tabs, moves, form),
            el('section', 'rc-panel', el('h2', '', 'Combat log'), log)),
        el('footer', 'rc-footer', hint, answers, act),
    );
    const cover = el('div', 'rc-cover');
    root.prepend(scenery, weather, shell, fx, cover);

    const wait = ms => new Promise(resolve => {
        const done = () => {
            clearTimeout(timer);
            skip = null;
            resolve();
        };
        const timer = setTimeout(done, fast ? ms / 2 : ms);
        skip = done;
    });
    const everyone = () => [...state.party, ...state.enemies];
    const unitOf = id => everyone().find(unit => unit.id === id);
    const you = () => unitOf(source.youId);
    const nameOf = id => unitOf(id)?.name ?? '';

    function showCover(heading, text, ...actions) {
        cover.replaceChildren(el('div', 'rc-cover-box', el('h2', '', heading), el('p', '', text), el('div', 'rc-cover-actions', ...actions)));
        cover.hidden = false;
    }

    function unitNode(unit) {
        const node = el('button', `rc-unit rc-${unit.kind}`);
        node.type = 'button';
        const parts = {
            node,
            figure: figure(unit),
            intent: el('span', 'rc-intent'),
            hp: el('span', 'rc-hp-text'),
            statuses: el('span', 'rc-statuses'),
            name: el('strong', '', unit.name),
        };
        if (unit.level) parts.name.append(el('small', 'rc-level', `Level ${levelName(unit.level)}`));
        node.append(parts.intent, parts.figure, parts.name, el('span', 'rc-hp', el('i', 'rc-ghost'), el('i', 'rc-fill')), parts.hp, parts.statuses);
        node.addEventListener('click', () => {
            const now = unitOf(unit.id);
            if (phase !== 'pick' || !now || now.gone) return;
            if (now.side === 'enemy' && now.hp > 0) enemyId = now.id;
            if (now.side === 'party') allyId = now.id;
            render();
        });
        units.set(unit.id, parts);
        (unit.side === 'enemy' ? enemies : party).append(node);
        if (!calm) node.animate([{ opacity: 0, translate: '0 -24px' }, { opacity: 1, translate: '0 0' }], { duration: 450, easing: 'ease-out' });
        return parts;
    }

    function renderUnit(unit) {
        const parts = units.get(unit.id) ?? unitNode(unit);
        const { node } = parts;
        const targeted = unit.side === 'enemy' ? unit.id === enemyId : unit.id === allyId && chosen?.target === 'ally';
        node.style.setProperty('--unit', unit.color);
        node.style.setProperty('--hp', unit.hp / unit.maxHp);
        node.classList.toggle('rc-low', unit.hp > 0 && unit.hp < unit.maxHp * 0.3);
        node.classList.toggle('rc-down', unit.hp <= 0);
        node.classList.toggle('rc-target', targeted && phase !== 'play');
        node.setAttribute('aria-pressed', String(targeted));

        const health = unit.gone ? 'Out of the fight' : unit.side === 'party' && unit.hp <= 0 ? `Downed, ${unit.downed} left to revive` : `${unit.hp} / ${unit.maxHp}`;
        parts.hp.textContent = unit.kind === 'army' ? `${troopsLeft(unit)} of ${unit.count} standing` : health;
        parts.statuses.replaceChildren(...unit.statuses.map(({ type, turns }) => {
            const badge = el('span', `rc-status rc-is-${type}`, icon(STATUS[type].icon), String(turns));
            badge.title = `${STATUS[type].label}, ${turns} round${turns === 1 ? '' : 's'} left`;
            return badge;
        }));

        if (unit.kind === 'army') {
            const standing = Math.ceil(ARMY_FIGURES * unit.hp / unit.maxHp);
            [...parts.figure.querySelectorAll('.rc-troop, svg')].forEach((child, index) => child.classList.toggle('rc-fallen', index >= standing));
        }
        parts.intent.replaceChildren();
        if (unit.intent && unit.hp > 0 && phase !== 'play') {
            const { move, targetId } = unit.intent;
            const aim = move.target === 'enemies' ? 'everyone' : move.target === 'enemy' || move.target === 'ally' ? nameOf(targetId) : '';
            parts.intent.classList.toggle('rc-heavy', move.power === 'heavy');
            parts.intent.append(icon(move.power === 'heavy' ? 'fa-triangle-exclamation' : KIND_ICON[move.kind]), aim ? `${move.name} on ${aim}` : move.name);
        }
    }

    function renderLook() {
        const { look } = state;
        title.textContent = look.title;
        place.textContent = look.place;
        root.dataset.layout = look.layout;
        root.dataset.frame = look.frame;
        weather.dataset.kind = look.weather;
        const version = JSON.stringify(look.backdrop ?? null);
        if (version !== backdrop) {
            backdrop = version;
            scenery.replaceChildren(...(look.backdrop ? [backdropFrame(look.backdrop)] : []));
        }
    }

    // Every strike you could lead this round, one for each group of friends who can join.
    function strikes() {
        const player = you();
        if (isStunned(player)) return [];
        const partners = state.party.filter(unit => unit !== player && unit.hp > 0 && !isStunned(unit) && (!free || free.includes(unit.id)));
        return teamGroups(partners).map(group => {
            const members = [player, ...group];
            const names = group.length > 1 && group.length === partners.length ? 'everyone' : joinNames(group.map(unit => unit.name));
            return {
                ...teamMove(state.teams, members, state.party.length), names, note: `With ${names}.`,
                members: members.map(unit => unit.id), cooldown: Math.max(...members.map(unit => unit.teamRest)),
            };
        });
    }

    const isChosen = move => chosen?.id === move.id && chosen.members?.join() === move.members?.join();

    function choose(move) {
        chosen = move;
        note = '';
        render();
    }

    function renderMoves() {
        const player = you() ?? WATCHER;
        const locked = phase !== 'pick' || player.hp <= 0;
        tabs.replaceChildren(...TABS.filter(([id]) => id !== 'team' || state.party.length > 1).map(([id, iconName, label]) => {
            const node = button('rc-tab', iconName, label, () => {
                tab = id;
                if (id === 'defend') choose(DEFEND);
                else render();
            });
            node.setAttribute('aria-pressed', String(tab === id));
            node.disabled = locked;
            return node;
        }));
        const list = tab === 'defend' ? [DEFEND] : tab === 'team' ? strikes() : player.moves.filter(move => tabOf(move) === tab);
        moves.replaceChildren(...list.map(move => {
            const left = move.uses > 0 ? `${move.uses} left` : move.uses === 0 ? 'None left' : move.cooldown ? 'Resting' : move.members ? (move.target === 'enemies' ? 'Hits all' : '') : move.power === 'heavy' ? 'Heavy' : '';
            const node = el('button', 'rc-move', icon(KIND_ICON[move.kind]), el('strong', '', move.name), el('span', '', move.note), el('small', '', left));
            node.type = 'button';
            node.disabled = locked || !usable(move);
            node.setAttribute('aria-pressed', String(isChosen(move)));
            node.addEventListener('click', () => choose(move));
            return node;
        }));
        if (!list.length) moves.append(el('p', '', player === WATCHER ? `You are watching this ${state.duel ? 'duel' : 'fight'}.` : tab === 'team' ? 'No one can strike together right now.' : 'Nothing here for this character.'));
        input.disabled = send.disabled = locked;
        tabs.hidden = form.hidden = player === WATCHER;
    }

    function pickHint() {
        const player = you();
        if (player.hp <= 0) return downText(player);
        if (note) return note;
        if (!chosen) return 'Pick a move, or write your own.';
        const aim = { enemy: nameOf(enemyId), enemies: 'all enemies', ally: nameOf(allyId), party: 'the whole party', self: '' }[chosen.target];
        return `${chosen.name}${chosen.names ? ` with ${chosen.names}` : ''}${aim ? ` on ${aim}` : ''}${chosen.id === 'custom' ? ` (judged ${chosen.power})` : ''}`;
    }

    function renderFooter() {
        const player = you() ?? WATCHER;
        hint.textContent = phase === 'pick' ? pickHint() : said;
        act.hidden = held.length > 0;
        act.disabled = phase !== 'pick' || (player.hp > 0 && !chosen);
        act.querySelector('span').textContent = player.hp > 0 ? 'End turn' : 'Continue';
        // Buttons that stay the same are kept, so whoever is about to press one does not lose it.
        if ([...answers.children].map(node => node.textContent).join() !== held.map(({ label }) => label).join()) {
            answers.replaceChildren(...held.map(({ label, icon: iconName, main }, index) => button(main ? 'rc-act' : 'rc-small', iconName, label, () => held[index]?.onClick())));
        }
        answers.hidden = !held.length;
    }

    function render(next = state) {
        state = next;
        if (!state.enemies.some(unit => unit.id === enemyId && unit.hp > 0)) enemyId = state.enemies.find(unit => unit.hp > 0)?.id ?? enemyId;
        const current = new Set(everyone().map(unit => unit.id));
        for (const [id, parts] of units) {
            if (current.has(id)) continue;
            parts.node.remove();
            units.delete(id);
        }
        everyone().forEach(renderUnit);
        const foe = unitOf(enemyId);
        if (foe) root.style.setProperty('--rcc-accent', foe.color);
        round.textContent = `Round ${state.round}`;
        renderLook();
        renderMoves();
        renderFooter();
    }

    function write(lines, className = '') {
        log.append(...lines.map(line => el('p', className, line)));
        while (log.children.length > 120) log.firstChild.remove();
        log.scrollTop = log.scrollHeight;
    }

    function locate(unit) {
        const box = units.get(unit.id).figure.getBoundingClientRect();
        const base = fx.getBoundingClientRect();
        return { x: box.left - base.left + box.width / 2, y: box.top - base.top + box.height / 2, size: Math.min(box.width, box.height) };
    }

    function floatText(unit, text, kind) {
        const { x, y } = locate(unit);
        const node = el('span', `rc-float rc-float-${kind}`, text);
        node.style.left = `${x}px`;
        node.style.top = `${y}px`;
        fx.append(node);
        setTimeout(() => node.remove(), 1100);
    }

    function recoil(unit, hard) {
        if (calm) return;
        const target = units.get(unit.id).figure;
        const push = hard ? 14 : 8;
        target.animate([
            { translate: '0 0', filter: 'brightness(3)' }, { translate: `${push}px 0` }, { translate: `${-push}px 0`, filter: 'brightness(1.6)' }, { translate: `${push / 2}px 0` }, { translate: '0 0', filter: 'none' },
        ], { duration: 380 });
        if (hard) shell.animate([{ translate: '0 0' }, { translate: '-7px 5px' }, { translate: '6px -4px' }, { translate: '-3px 2px' }, { translate: '0 0' }], { duration: 300 });
    }

    // Shows one event. "next" is the fight as it is after it. "quick" leaves out the slow parts, for someone who fell behind.
    async function show(event, next, quick = false) {
        if (event.type === 'action') {
            const { actor, move, results, members = [actor] } = event;
            banner.textContent = `${joinNames(members.map(unit => unit.name))}: ${move.name}`;
            if (!calm && !quick) {
                const lean = actor.side === 'party' ? -16 : 16;
                members.forEach(unit => units.get(unit.id).figure.animate([{ translate: '0 0' }, { translate: `0 ${lean}px`, scale: 1.08 }, { translate: '0 0' }], { duration: 420, easing: 'ease-out' }));
                if (move.effect) await playEffect(fx, move.effect, next.effects, { from: locate(actor), targets: results.map(result => locate(result.unit)), color: actor.color });
            }
            if (closed) return;
            render(next);
            for (const result of results) {
                if (result.miss) floatText(result.unit, 'Miss', 'miss');
                else if (result.immune) floatText(result.unit, 'No effect', 'miss');
                else if (result.heal) floatText(result.unit, `+${result.amount}`, 'heal');
                else if (result.amount) {
                    floatText(result.unit, `-${result.amount}`, result.crit ? 'crit' : 'hurt');
                    recoil(result.unit, result.crit || move.power === 'heavy');
                } else if (result.status) floatText(result.unit, STATUS[result.status].label, 'miss');
            }
        } else {
            banner.textContent = describe(event)[0];
            render(next);
            if (event.type === 'status') {
                floatText(event.unit, `-${event.amount}`, 'hurt');
                recoil(event.unit, false);
            }
            if (event.type === 'note' && event.tone === 'bad') recoil(event.unit, false);
        }
        if (!quick) await wait(event.type === 'note' ? 1100 : event.type === 'action' ? 750 : 500);
    }

    function enter(next, text = '', buttons = []) {
        phase = next;
        said = text;
        held = buttons;
        if (state) render();
    }

    root.addEventListener('keydown', event => event.stopPropagation());
    root.addEventListener('cancel', event => {
        if (event.target !== root) return;
        event.preventDefault();
        goAway();
    });
    root.addEventListener('close', () => {
        closed = true;
        skip?.();
        root.remove();
        onClose();
    }, { once: true });

    return {
        root, chat, render, show, write, showCover, setCalm, choose, nameOf,
        hideCover: () => { cover.hidden = true; },
        isCovered: () => !cover.hidden,
        close: () => closeNow(root),
        // Ends the pause after what is being shown.
        hurry: () => skip?.(),
        // For an enemy whose picture arrived after it was drawn.
        repaint(unit) {
            const parts = units.get(unit.id);
            if (!parts) return;
            const node = figure(unit);
            parts.figure.replaceWith(node);
            parts.figure = node;
            renderUnit(unit);
        },
        you,
        tell(text) { story.textContent = text; },
        announce(text) { banner.textContent = text; },
        // Lets the player choose. "free" holds the friends who can still be asked to join in, or is null when all can.
        pick(options) {
            ({ free = null, onTurn, onWrite } = options);
            enter('pick');
        },
        // Shows a sentence in place of the hint, until the player chooses something.
        notice(text) {
            note = text;
            if (state) renderFooter();
        },
        clearWriting: () => { input.value = ''; },
        // Keeps the choice on screen while it cannot be changed. "buttons" is a list of { label, icon, main, onClick }.
        hold: (text, buttons = []) => enter('hold', text, buttons),
        // The round plays out. What was chosen before is forgotten.
        play(text) {
            if (phase !== 'play') root.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
            chosen = null;
            note = '';
            tab = 'attack';
            enter('play', text);
        },
        reset() {
            units.forEach(parts => parts.node.remove());
            units.clear();
            log.replaceChildren();
            banner.textContent = '';
            enemyId = '';
            allyId = source.youId;
            chosen = null;
            state = null;
        },
        open() {
            document.body.append(root);
            root.showModal();
        },
    };
}
