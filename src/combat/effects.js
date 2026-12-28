const travel = 'left:var(--from-x);top:var(--from-y);translate:-50% -50%;rotate:var(--angle)';
const atTarget = 'left:var(--to-x);top:var(--to-y);translate:-50% -50%';
const flight = '@keyframes fly{to{translate:calc(-50% + var(--dx)) calc(-50% + var(--dy))}}@keyframes gone{to{opacity:0}}';
const burst = '@keyframes burst{0%{scale:.1;opacity:0}20%{opacity:1}100%{scale:1;opacity:0}}';

// Same format the AI uses for its own animations, so these double as fallbacks.
const BUILT_IN = {
    slash: {
        ms: 650, hit: 180, html: '<i></i><i></i>',
        css: `i{${atTarget};width:calc(var(--size)*1.8);height:calc(var(--size)*.1);border-radius:50%;rotate:-38deg;scale:0 1;background:linear-gradient(90deg,transparent,#fff 40%,var(--color),transparent);filter:drop-shadow(0 0 12px var(--color));animation:cut .45s ease-out forwards}i+i{rotate:34deg;animation-delay:.14s}@keyframes cut{45%{scale:1 1;opacity:1}100%{scale:1.15 .1;opacity:0}}`,
    },
    claw: {
        ms: 650, hit: 200, html: '<i></i><i></i><i></i>',
        css: `i{${atTarget};width:calc(var(--size)*.08);height:calc(var(--size)*1.3);border-radius:50%;rotate:24deg;scale:1 0;transform-origin:top;background:linear-gradient(transparent,#fff,var(--color),transparent);filter:drop-shadow(0 0 8px var(--color));animation:rake .5s ease-out forwards}i:nth-child(1){margin-left:calc(var(--size)*-.3)}i:nth-child(2){animation-delay:.05s}i:nth-child(3){margin-left:calc(var(--size)*.3);animation-delay:.1s}@keyframes rake{50%{scale:1 1;opacity:1}100%{scale:.2 1.1;opacity:0}}`,
    },
    shot: {
        ms: 650, hit: 230, html: '<b></b><i></i><u></u>',
        css: `b{${travel};width:46px;height:46px;border-radius:50%;background:radial-gradient(#fff,#ffd27a 35%,transparent 70%);animation:gone .16s forwards}i{${travel};width:44px;height:5px;border-radius:9px;background:linear-gradient(90deg,transparent,#fff);box-shadow:0 0 14px var(--color);animation:fly .22s linear forwards,gone .01s .22s forwards}u{${atTarget};width:var(--size);height:var(--size);border-radius:50%;opacity:0;background:repeating-conic-gradient(#fff 0 4deg,transparent 4deg 30deg);mask:radial-gradient(transparent 20%,#000 22%,transparent 68%);animation:burst .35s .2s ease-out}${flight}${burst}`,
    },
    fire: {
        ms: 950, hit: 400, html: '<i></i><u></u><b></b>',
        css: `i{${travel};width:54px;height:40px;border-radius:50% 60% 60% 50%;background:radial-gradient(circle at 65%,#fff,#ffcf5a 30%,#ff6a1a 60%,transparent 75%);filter:drop-shadow(0 0 20px #ff7a1a);animation:fly .38s ease-in forwards,gone .01s .38s forwards}u,b{${atTarget};width:calc(var(--size)*1.9);height:calc(var(--size)*1.9);border-radius:50%;opacity:0;background:radial-gradient(#fff4c8,#ffb13b 25%,#f2521b 48%,transparent 70%);animation:burst .5s .36s ease-out}b{background:none;border:5px solid #ffb35a;box-sizing:border-box;animation-delay:.42s}${flight}${burst}`,
    },
    lightning: {
        ms: 700, hit: 160, html: '<i></i><u></u>',
        css: `i{left:var(--to-x);top:0;width:calc(var(--size)*.7);height:var(--to-y);translate:-50% 0;background:linear-gradient(var(--color),#fff);clip-path:polygon(46% 0,60% 0,48% 34%,72% 30%,44% 66%,62% 62%,50% 100%,36% 70%,20% 73%,42% 40%,26% 44%);filter:drop-shadow(0 0 16px var(--color));animation:flicker .5s steps(1) forwards}u{${atTarget};width:calc(var(--size)*1.6);height:calc(var(--size)*1.6);border-radius:50%;background:radial-gradient(#fff,var(--color) 30%,transparent 68%);opacity:0;animation:burst .45s .1s}@keyframes flicker{0%{opacity:0}15%{opacity:1}30%{opacity:.2}45%{opacity:1}70%{opacity:.4}100%{opacity:0}}${burst}`,
    },
    ice: {
        ms: 850, hit: 330, html: '<i></i><i></i><i></i><u></u>',
        css: `i{${travel};width:56px;height:14px;clip-path:polygon(0 50%,30% 0,100% 50%,30% 100%);background:linear-gradient(90deg,#7fc6ff,#fff);animation:fly .32s ease-in forwards,gone .01s .4s forwards}i:nth-child(2){margin-top:-24px;animation-delay:.06s,.46s}i:nth-child(3){margin-top:24px;animation-delay:.1s,.5s}u{${atTarget};width:calc(var(--size)*1.6);height:calc(var(--size)*1.6);opacity:0;clip-path:polygon(50% 0,58% 36%,93% 25%,66% 50%,93% 75%,58% 64%,50% 100%,42% 64%,7% 75%,34% 50%,7% 25%,42% 36%);background:radial-gradient(#fff,#8fd0ff 60%,transparent);animation:burst .5s .3s ease-out}${flight}${burst}`,
    },
    smash: {
        ms: 750, hit: 200, html: '<b></b><i></i><u></u>',
        css: `b{${atTarget};width:calc(var(--size)*1.5);height:calc(var(--size)*1.5);background:#fff;clip-path:polygon(50% 0,61% 30%,90% 12%,74% 42%,100% 55%,72% 63%,80% 95%,52% 74%,28% 100%,30% 66%,0 60%,26% 44%,8% 14%,40% 31%);animation:burst .4s ease-out;opacity:0}i,u{${atTarget};box-sizing:border-box;width:calc(var(--size)*2);height:calc(var(--size)*2);border:7px solid var(--color);border-radius:50%;opacity:0;animation:burst .5s .1s ease-out}u{border-width:2px;animation-delay:.2s}${burst}`,
    },
    shadow: {
        ms: 1000, hit: 460, html: '<i></i><u></u>',
        css: `i{${travel};width:62px;height:62px;border-radius:50%;background:radial-gradient(#07030c 45%,var(--color) 62%,transparent 74%);filter:drop-shadow(0 0 20px var(--color));animation:fly .44s ease-in forwards,gone .01s .44s forwards}u{${atTarget};width:calc(var(--size)*1.8);height:calc(var(--size)*1.8);border-radius:50%;opacity:0;background:radial-gradient(#07030c 25%,var(--color) 45%,transparent 68%);animation:collapse .5s .42s ease-in}@keyframes collapse{0%{scale:1.2;opacity:0}35%{opacity:1}100%{scale:0;opacity:1;rotate:180deg}}${flight}`,
    },
    heal: {
        ms: 1000, hit: 350, html: '<u></u><b>+</b><b>+</b><b>+</b>',
        css: `u{${atTarget};width:calc(var(--size)*1.5);height:calc(var(--size)*1.5);border-radius:50%;background:radial-gradient(#bfffd0aa,#58d68a55 45%,transparent 70%);opacity:0;animation:burst .9s ease-out}b{left:var(--to-x);top:var(--to-y);font:700 calc(var(--size)*.32) sans-serif;color:#a5ffc0;text-shadow:0 0 12px #4fdc86;opacity:0;animation:rise .8s ease-out}b:nth-child(2){margin-left:calc(var(--size)*-.45)}b:nth-child(3){margin-left:calc(var(--size)*.2);animation-delay:.12s}b:nth-child(4){margin-left:calc(var(--size)*-.1);animation-delay:.22s}@keyframes rise{0%{translate:0 20%;opacity:0}30%{opacity:1}100%{translate:0 -160%;opacity:0}}${burst}`,
    },
    guard: {
        ms: 750, hit: 200, html: '<i></i>',
        css: `i{${atTarget};width:calc(var(--size)*1.35);height:calc(var(--size)*1.5);clip-path:polygon(50% 0,95% 14%,90% 62%,50% 100%,10% 62%,5% 14%);background:linear-gradient(135deg,#fffc,var(--color) 45%,#fff3);opacity:0;animation:raise .7s ease-out}@keyframes raise{0%{scale:.5;opacity:0}30%{scale:1.08;opacity:.85}60%{scale:1;opacity:.7}100%{scale:1.05;opacity:0}}`,
    },
};

BUILT_IN.together = {
    ms: 1150, hit: 520, html: '<i></i><i></i><i></i><i></i><b></b><u></u>',
    css: `i{${atTarget};width:calc(var(--size)*3);height:calc(var(--size)*.12);border-radius:50%;scale:0 1;background:linear-gradient(90deg,transparent,#fff,var(--color),#fff,transparent);animation:meet .55s ease-in forwards}i:nth-child(2){rotate:45deg;animation-delay:.05s}i:nth-child(3){rotate:90deg;animation-delay:.1s}i:nth-child(4){rotate:135deg;animation-delay:.15s}b,u{${atTarget};box-sizing:border-box;width:calc(var(--size)*2.4);height:calc(var(--size)*2.4);border-radius:50%;opacity:0}b{background:radial-gradient(#fff 15%,var(--color) 38%,transparent 68%);animation:burst .5s .5s ease-out}u{border:8px solid #fff;animation:burst .55s .56s ease-out}@keyframes meet{55%{scale:1 1;opacity:1}100%{scale:.1 1.6;opacity:0}}${burst}`,
};

export const EFFECT_NAMES = Object.keys(BUILT_IN);

const BASE = 'html,body{margin:0;height:100%;overflow:hidden;background:transparent}.fx,.fx *{position:absolute}.fx{inset:0}';

// AI markup only ever runs in here: no scripts, no network, no access to the app.
function sealedFrame(className, css, body) {
    const frame = document.createElement('iframe');
    frame.className = className;
    frame.setAttribute('sandbox', '');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>${css}</style>${body}`;
    return frame;
}

export function backdropFrame({ html, css }) {
    return sealedFrame('rc-backdrop', `html,body{margin:0;height:100%;overflow:hidden}${css}`, html);
}

export function playEffect(layer, name, custom, { from, targets, color }) {
    const effect = custom.get(name) ?? BUILT_IN[name] ?? BUILT_IN.smash;
    const px = value => `${Math.round(value)}px`;
    const body = targets.map(to => {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const vars = [
            `--from-x:${px(from.x)}`, `--from-y:${px(from.y)}`, `--to-x:${px(to.x)}`, `--to-y:${px(to.y)}`,
            `--dx:${px(dx)}`, `--dy:${px(dy)}`, `--angle:${Math.atan2(dy, dx).toFixed(3)}rad`, `--size:${px(to.size)}`, `--color:${color}`,
        ];
        return `<div class="fx" style="${vars.join(';')}">${effect.html}</div>`;
    }).join('');

    const frame = sealedFrame('rc-fx', BASE + effect.css, body);
    return new Promise(resolve => {
        frame.addEventListener('load', () => {
            setTimeout(resolve, effect.hit);
            setTimeout(() => frame.remove(), effect.ms + 100);
        }, { once: true });
        layer.append(frame);
    });
}
