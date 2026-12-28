// The two skill checks: timing attacks, and steering the soul through an enemy's attack.
const isChatting = event => Boolean(event.target.closest?.('.rk-chat'));
const isAside = event => Boolean(event.target.closest?.('.rk-chat, .rc-tools'));
const SIZE = 150;
const OUTSIDE = 45;
const BAR_SPEED = 260;
const SOUL_SPEED = 125;
const SOUL_SLOW = 60;
const DRAG_SPEED = 260;
const SOUL_RADIUS = 4;
const SAFE_SECONDS = 1;
const GRAZE_RANGE = 13;
const BEAM_WARNING = 0.6;
const BEAM_END = 0.8;
const OPEN_SECONDS = 0.5;
const CLOSE_SECONDS = 0.3;
const MAX_STEP = 0.05;
const UNSEEN_MS = 1000;

const between = (min, max) => min + Math.random() * (max - min);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Positions are measured from the top left corner of the box.
function edge() {
    const side = Math.floor(Math.random() * 3);
    if (side === 0) return { x: between(0, SIZE), y: -OUTSIDE };
    return { x: side === 1 ? -OUTSIDE : SIZE + OUTSIDE, y: between(0, SIZE * 0.8) };
}

function towards(from, to, speed) {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

const PATTERNS = {
    rain: { every: 0.24, spawn: (source, add) => add({ x: between(5, SIZE - 5), y: -OUTSIDE, vx: 0, vy: between(75, 115) }) },
    aimed: {
        every: 0.55,
        spawn(source, add, soul) {
            const from = edge();
            add({ ...from, ...towards(from, soul, 120) });
        },
    },
    fan: {
        every: 0.15,
        spawn(source, add) {
            const angle = Math.PI / 2 + Math.sin(source.turn * 0.4) * 0.7;
            add({ x: SIZE / 2, y: -OUTSIDE, vx: Math.cos(angle) * 100, vy: Math.sin(angle) * 100 });
        },
    },
    ring: {
        every: 1,
        spawn(source, add) {
            const from = { x: Math.random() < 0.5 ? -25 : SIZE + 25, y: Math.random() < 0.5 ? -25 : SIZE + 25 };
            const middle = Math.atan2(SIZE / 2 - from.y, SIZE / 2 - from.x);
            for (let i = -2; i <= 2; i++) {
                const angle = middle + i * 0.27 + (source.turn % 2) * 0.13;
                add({ ...from, vx: Math.cos(angle) * 80, vy: Math.sin(angle) * 80 });
            }
        },
    },
    walls: {
        every: 1.35,
        spawn(source, add) {
            const fromLeft = source.turn % 2 === 0;
            const gap = between(30, SIZE - 30);
            for (let y = 8; y < SIZE; y += 16) {
                if (Math.abs(y - gap) > 26) add({ x: fromLeft ? -OUTSIDE : SIZE + OUTSIDE, y, vx: fromLeft ? 88 : -88, vy: 0 });
            }
        },
    },
    sweep: {
        every: 0.75,
        spawn(source, add, soul) {
            const across = Math.random() < 0.5;
            add({ beam: true, across, at: clamp((across ? soul.y : soul.x) + between(-16, 16), 10, SIZE - 10) });
        },
    },
    bounce: {
        every: 0.9,
        spawn(source, add) {
            if (source.turn > 4) return;
            const angle = between(0.4, Math.PI - 0.4);
            add({ x: between(20, SIZE - 20), y: 8, vx: Math.cos(angle) * 75, vy: Math.sin(angle) * 75, bounce: true });
        },
    },
    homing: {
        every: 1,
        spawn(source, add, soul) {
            const from = edge();
            add({ ...from, ...towards(from, soul, 68), homing: 2.6 });
        },
    },
    cross: {
        every: 1.25,
        spawn(source, add, soul) {
            for (const across of [true, false]) add({ beam: true, across, at: clamp((across ? soul.y : soul.x) + between(-12, 12), 10, SIZE - 10) });
        },
    },
    spiral: {
        every: 0.26,
        spawn(source, add) {
            const angle = source.turn * 0.55;
            const from = { x: SIZE / 2 + Math.cos(angle) * 110, y: SIZE / 2 + Math.sin(angle) * 110 };
            const past = { x: SIZE / 2 + Math.cos(angle + 2) * 32, y: SIZE / 2 + Math.sin(angle + 2) * 32 };
            add({ ...from, ...towards(from, past, 78) });
        },
    },
    crossfire: {
        every: 0.62,
        spawn(source, add) {
            add({ x: -OUTSIDE, y: between(8, SIZE - 8), vx: 105, vy: 0 });
            add({ x: SIZE + OUTSIDE, y: between(8, SIZE - 8), vx: -105, vy: 0 });
        },
    },
    wave: {
        every: 0.2,
        spawn(source, add) {
            const right = Math.floor(source.turn / 14) % 2 === 0;
            add({ x: right ? -OUTSIDE : SIZE + OUTSIDE, y: SIZE / 2 + Math.sin(source.turn * 0.45) * 60, vx: right ? 92 : -92, vy: 0 });
        },
    },
};

const FORCE = { light: [0.8, 0.9], normal: [1, 1], heavy: [1.3, 1.12] };

// Drawn pointing right, then turned to face the way they travel.
const BULLETS = {
    orb(pen) { pen.beginPath(); pen.arc(0, 0, 5, 0, 7); pen.fill(); },
    star(pen) {
        pen.beginPath();
        for (let i = 0; i < 8; i++) pen.lineTo(Math.cos(i * Math.PI / 4) * (i % 2 ? 2.5 : 7), Math.sin(i * Math.PI / 4) * (i % 2 ? 2.5 : 7));
        pen.fill();
    },
    spear(pen) { pen.fillRect(-10, -1, 14, 2); pen.beginPath(); pen.moveTo(10, 0); pen.lineTo(2, -4); pen.lineTo(2, 4); pen.fill(); },
    bone(pen) { pen.fillRect(-7, -1.5, 14, 3); for (const x of [-9, 5]) { pen.fillRect(x, -4, 4, 4); pen.fillRect(x, 0, 4, 4); } },
    flame(pen) { pen.beginPath(); pen.arc(2, 0, 5, -1.7, 1.7); pen.lineTo(-10, 0); pen.fill(); },
    shard(pen) { pen.beginPath(); pen.moveTo(9, 0); pen.lineTo(0, -4); pen.lineTo(-8, 0); pen.lineTo(0, 4); pen.fill(); },
    bullet(pen) { pen.fillRect(-6, -2, 9, 4); pen.fillRect(3, -1, 3, 2); },
    card(pen) { pen.fillRect(-7, -5, 14, 10); pen.fillStyle = '#000'; pen.fillRect(-2, -1, 4, 2); },
    skull(pen) { pen.beginPath(); pen.arc(0, -1, 6, 0, 7); pen.fill(); pen.fillRect(-3, 3, 6, 5); pen.fillStyle = '#000'; pen.fillRect(-4, -2, 3, 3); pen.fillRect(1, -2, 3, 3); },
    blade(pen) { pen.beginPath(); pen.moveTo(11, 0); pen.lineTo(-3, -3); pen.lineTo(-3, 3); pen.fill(); pen.fillRect(-5, -5, 2, 10); pen.fillRect(-10, -1, 5, 2); },
    drop(pen) { pen.beginPath(); pen.arc(3, 0, 4, -1.9, 1.9); pen.lineTo(-7, 0); pen.fill(); },
    crown(pen) { pen.fillRect(-7, 2, 14, 4); for (const x of [-7, -2, 3]) pen.fillRect(x, -5, 4, 8); },
};
const UPRIGHT = ['orb', 'star', 'crown', 'skull'];

export const PATTERN_NAMES = Object.keys(PATTERNS);
export const BULLET_NAMES = Object.keys(BULLETS);

const HEART = ['.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..', '...XX...'];

function drawSoul(pen, { x, y }) {
    pen.fillStyle = '#ff0000';
    HEART.forEach((row, line) => [...row].forEach((cell, column) => {
        if (cell === 'X') pen.fillRect(Math.round(x) - 8 + column * 2, Math.round(y) - 7 + line * 2, 2, 2);
    }));
}

// Browsers stop drawing a window nobody can see. With "keepGoing" the time still passes then, so friends are not left waiting.
function loop(signal, frame, keepGoing = false) {
    return new Promise(resolve => {
        let last = performance.now();
        let drawing = 0;
        let timer = 0;
        const next = () => {
            drawing = requestAnimationFrame(now => tick(clamp((now - last) / 1000, 0, MAX_STEP), now));
            if (keepGoing) timer = setTimeout(() => tick((performance.now() - last) / 1000, performance.now()), UNSEEN_MS);
        };
        function tick(seconds, now) {
            cancelAnimationFrame(drawing);
            clearTimeout(timer);
            last = now;
            let left = seconds;
            do {
                if (signal.aborted || frame(Math.min(left, MAX_STEP))) return resolve();
                left -= MAX_STEP;
            } while (left > 0);
            next();
        }
        next();
    });
}

// One row per attacker. Each press stops the bar that is furthest along. Bars of a team run side by side.
// Returns the accuracy per attacker: 0 for a miss, up to 1 for a perfect hit.
// With friends each player only stops the bars that are "isMine". "results" fills up with what the others did, and "onStop" hears about your own.
// Whoever has not answered "patience" seconds after your own bars are done counts as a miss.
export async function timeAttacks(canvas, { attackers, surface, signal, isMine = () => true, results = new Map(), onStop = () => {}, patience = 0, keepGoing = false }) {
    const pen = canvas.getContext('2d');
    const input = new AbortController();
    const { width, height } = canvas;
    const rowHeight = Math.min(38, height / attackers.length);
    const top = (height - rowHeight * attackers.length) / 2;
    const left = 40;
    const aim = left + 34;
    let elapsed = 0;
    let waited = 0;
    const delays = new Map();
    const rows = attackers.map(({ id, team = id, color, image }, index) => {
        if (!delays.has(team)) delays.set(team, index ? Math.floor(Math.random() * 3) * 45 : 0);
        return { id, color, image, mine: isMine(id), y: top + index * rowHeight, x: width - 10 + delays.get(team), accuracy: null, after: 0 };
    });

    const press = event => {
        if (event.type === 'pointerdown' && isAside(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const waiting = rows.filter(row => row.mine && row.accuracy === null);
        if (elapsed < 0.15 || !waiting.length) return;
        const first = Math.min(...waiting.map(row => row.x));
        for (const row of waiting.filter(item => item.x - first < 4)) {
            const distance = Math.abs(row.x - aim);
            row.accuracy = distance <= 7 ? 1 : Math.max(0.1, 1 - distance / 170);
            onStop(row.id, row.accuracy);
        }
    };
    surface.addEventListener('pointerdown', press, { signal: input.signal });
    window.addEventListener('keydown', event => {
        if (!isChatting(event) && !event.repeat && ['z', 'Z', 'Enter', ' '].includes(event.key)) press(event);
    }, { capture: true, signal: input.signal });

    await loop(signal, seconds => {
        elapsed += seconds;
        pen.clearRect(0, 0, width, height);
        if (rows.every(row => !row.mine || row.accuracy !== null)) waited += seconds;
        for (const row of rows) {
            if (!row.mine && row.accuracy === null && (results.has(row.id) || waited > patience)) {
                row.accuracy = results.get(row.id) ?? 0;
                if (row.accuracy === 1) row.x = aim;
            }
            if (row.accuracy === null) {
                row.x -= BAR_SPEED * seconds;
                if (row.mine && row.x < left - 6) {
                    row.accuracy = 0;
                    onStop(row.id, 0);
                }
            } else {
                row.after += seconds;
            }
            const y = row.y + 2;
            const tall = rowHeight - 4;
            if (row.image?.naturalWidth) {
                // Portraits are taller than wide, so only the top square is drawn.
                const { naturalWidth: wide, naturalHeight: high } = row.image;
                const cut = Math.min(wide, high);
                const size = Math.min(28, tall);
                pen.drawImage(row.image, (wide - cut) / 2, (high - cut) * 0.12, cut, cut, 2, y + (tall - size) / 2, size, size);
            }
            pen.strokeStyle = '#2a2a9c';
            pen.lineWidth = 2;
            pen.strokeRect(left, y + 1, width - left - 4, tall - 2);
            pen.strokeStyle = row.color;
            pen.strokeRect(aim - 8, y + 1, 16, tall - 2);
            if (row.accuracy === 0 || row.x > width - 6 || row.x < left - 6) continue;
            const grow = row.after * 50;
            pen.globalAlpha = Math.max(0, 1 - row.after * 2.5);
            pen.fillStyle = row.accuracy === 1 ? '#ffff00' : row.accuracy ? row.color : '#fff';
            pen.fillRect(Math.round(row.x) - 3 - grow / 4, y - grow / 4, 6 + grow / 2, tall + grow / 2);
            pen.globalAlpha = 1;
        }
        return rows.every(row => row.accuracy !== null && (row.accuracy === 0 || row.after > 0.4));
    }, keepGoing);
    input.abort();
    return new Map(rows.map(row => [row.id, row.accuracy ?? 0]));
}

function steer(canvas, surface, input) {
    const held = new Set();
    const drag = { x: 0, y: 0 };
    let last = null;
    const names = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', Shift: 'slow', x: 'slow' };
    const key = event => {
        const name = names[event.key.length === 1 ? event.key.toLowerCase() : event.key];
        if (!name || (isChatting(event) && event.type === 'keydown')) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.type === 'keydown') held.add(name);
        else held.delete(name);
    };
    window.addEventListener('keydown', key, { capture: true, signal: input.signal });
    window.addEventListener('keyup', key, { capture: true, signal: input.signal });
    window.addEventListener('blur', () => held.clear(), { signal: input.signal });

    // Dragging works anywhere on the screen, so a thumb never has to cover the box.
    surface.addEventListener('pointerdown', event => {
        if (isAside(event)) return;
        event.preventDefault();
        last = event;
    }, { signal: input.signal });
    window.addEventListener('pointermove', event => {
        if (event.pointerId !== last?.pointerId) return;
        const scale = canvas.width / canvas.getBoundingClientRect().width * 1.2;
        drag.x += (event.clientX - last.clientX) * scale;
        drag.y += (event.clientY - last.clientY) * scale;
        last = event;
    }, { signal: input.signal });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { last = null; }, { signal: input.signal });

    return (soul, seconds) => {
        let x = held.has('right') - held.has('left');
        let y = held.has('down') - held.has('up');
        const speed = (held.has('slow') ? SOUL_SLOW : SOUL_SPEED) * seconds;
        x *= speed;
        y *= speed;
        const distance = Math.hypot(drag.x, drag.y);
        if (distance > 0) {
            const part = Math.min(1, DRAG_SPEED * seconds / distance);
            x += drag.x * part;
            y += drag.y * part;
            drag.x *= 1 - part;
            drag.y *= 1 - part;
        }
        soul.x = clamp(soul.x + x, 11, SIZE - 11);
        soul.y = clamp(soul.y + y, 10, SIZE - 10);
    };
}

function moveBullet(bullet, soul, seconds) {
    bullet.age += seconds;
    if (bullet.beam) return bullet.age < BEAM_END;
    if (bullet.homing > bullet.age) {
        const aim = towards(bullet, soul, Math.hypot(bullet.vx, bullet.vy));
        const turn = Math.min(1, 2.2 * seconds);
        bullet.vx += (aim.vx - bullet.vx) * turn;
        bullet.vy += (aim.vy - bullet.vy) * turn;
    }
    bullet.x += bullet.vx * seconds;
    bullet.y += bullet.vy * seconds;
    if (bullet.bounce) {
        if (bullet.x < 7 || bullet.x > SIZE - 7) bullet.vx = Math.abs(bullet.vx) * (bullet.x < 7 ? 1 : -1);
        if (bullet.y < 7 || bullet.y > SIZE - 7) bullet.vy = Math.abs(bullet.vy) * (bullet.y < 7 ? 1 : -1);
    }
    const reach = OUTSIDE + 15;
    return bullet.x > -reach && bullet.x < SIZE + reach && bullet.y > -reach && bullet.y < SIZE + reach;
}

function gapTo(bullet, soul) {
    if (!bullet.beam) return Math.hypot(bullet.x - soul.x, bullet.y - soul.y) - 4 - SOUL_RADIUS;
    if (bullet.age < BEAM_WARNING) return Infinity;
    return Math.abs((bullet.across ? soul.y : soul.x) - bullet.at) - 6 - SOUL_RADIUS;
}

function drawBullet(pen, bullet) {
    const { color } = bullet.wave.enemy;
    if (bullet.beam) {
        const live = bullet.age >= BEAM_WARNING;
        const size = live ? 13 : 1;
        pen.fillStyle = live ? '#fff' : color;
        pen.globalAlpha = live || Math.floor(bullet.age * 14) % 2 ? 1 : 0.4;
        if (bullet.across) pen.fillRect(-20, bullet.at - size / 2, SIZE + 40, size);
        else pen.fillRect(bullet.at - size / 2, -20, size, SIZE + 40);
        pen.globalAlpha = 1;
        return;
    }
    const { bullet: shape } = bullet.wave.move;
    pen.save();
    pen.globalAlpha = Math.min(1, bullet.age * 5);
    pen.translate(bullet.x, bullet.y);
    if (!UPRIGHT.includes(shape)) pen.rotate(Math.atan2(bullet.vy, bullet.vx));
    pen.fillStyle = color;
    pen.save();
    pen.scale(1.4, 1.4);
    BULLETS[shape](pen);
    pen.restore();
    pen.fillStyle = '#fff';
    BULLETS[shape](pen);
    pen.restore();
}

function drawBox(pen, open, spin) {
    const ghosts = open < 1 && spin ? 4 : 1;
    for (let i = ghosts - 1; i >= 0; i--) {
        const size = clamp(open - i * 0.12, 0, 1);
        pen.save();
        pen.globalAlpha = 1 - i * 0.25;
        pen.translate(SIZE / 2, SIZE / 2);
        if (spin) pen.rotate((1 - size) * Math.PI);
        pen.scale(size, size);
        if (!i) {
            pen.fillStyle = '#000';
            pen.fillRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
        }
        pen.strokeStyle = '#00c000';
        pen.lineWidth = 4;
        pen.strokeRect(-SIZE / 2 - 2, -SIZE / 2 - 2, SIZE + 4, SIZE + 4);
        pen.restore();
    }
}

// `from` is where the soul flies in from, in canvas pixels.
export async function dodge(canvas, { waves, seconds, from, spin, surface, signal, over, onHit, onGraze, keepGoing = false }) {
    const pen = canvas.getContext('2d');
    const input = new AbortController();
    const move = steer(canvas, surface, input);
    const corner = { x: Math.round((canvas.width - SIZE) / 2), y: Math.round((canvas.height - SIZE) / 2) };
    const home = { x: from.x - corner.x, y: from.y - corner.y };
    const middle = { x: SIZE / 2, y: SIZE / 2 };
    const soul = { ...middle };
    const crowd = waves.length ** 0.7;
    const sources = waves.map(wave => {
        const [density, speed] = FORCE[wave.move.power];
        const extra = wave.enemy.kind === 'army' ? 1.25 : 1;
        const { pace } = wave;
        return { wave, pattern: PATTERNS[wave.move.pattern], wait: 0.1 + Math.random() * 0.3, density: density * extra * pace.density / crowd, speed: speed * pace.speed, turn: 0 };
    });
    let bullets = [];
    let elapsed = -OPEN_SECONDS;
    let safe = 0;
    let closing = 0;

    const between2 = part => ({ x: home.x + (soul.x - home.x) * part, y: home.y + (soul.y - home.y) * part });

    await loop(signal, step => {
        elapsed += step;
        safe -= step;
        if (elapsed >= seconds || over()) closing += step;
        const open = closing ? 1 - closing / CLOSE_SECONDS : clamp(1 + elapsed / OPEN_SECONDS, 0, 1);

        if (elapsed >= 0 && !closing) {
            for (const source of sources) {
                source.wait -= step;
                if (source.wait > 0 || elapsed > seconds - 1) continue;
                source.wait += source.pattern.every / source.density;
                source.pattern.spawn(source, bullet => bullets.push({
                    ...bullet, vx: (bullet.vx ?? 0) * source.speed, vy: (bullet.vy ?? 0) * source.speed, age: 0, grazed: false, wave: source.wave,
                }), soul);
                source.turn += 1;
            }
            move(soul, step);
            bullets = bullets.filter(bullet => {
                if (!moveBullet(bullet, soul, step)) return false;
                if (safe > 0 || over()) return true;
                const gap = gapTo(bullet, soul);
                if (gap <= 0) {
                    safe = SAFE_SECONDS;
                    onHit(bullet.wave);
                    return Boolean(bullet.beam);
                }
                if (gap < GRAZE_RANGE && !bullet.grazed) {
                    bullet.grazed = true;
                    onGraze();
                }
                return true;
            });
        }

        pen.clearRect(0, 0, canvas.width, canvas.height);
        pen.save();
        pen.translate(corner.x, corner.y);
        drawBox(pen, clamp(open, 0, 1), spin);
        if (!closing) bullets.forEach(bullet => drawBullet(pen, bullet));
        if (safe <= 0 || closing || Math.floor(safe * 12) % 2) drawSoul(pen, open < 1 ? between2(clamp(open, 0, 1)) : soul);
        pen.restore();
        return closing >= CLOSE_SECONDS;
    }, keepGoing);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    input.abort();
}
