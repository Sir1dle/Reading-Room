// Animations for the sample fights, in the format the AI writes.
export const EFFECTS = {
    'Moon Cleave': {
        ms: 850, hit: 380, html: '<i></i><b></b>',
        css: 'i{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*2);height:calc(var(--size)*2);translate:-50% -50%;border-radius:50%;box-shadow:inset calc(var(--size)*.22) 0 0 #fff,inset calc(var(--size)*.34) 0 24px var(--color);filter:drop-shadow(0 0 18px var(--color));opacity:0;animation:sweep .7s ease-out}b{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*2.6);height:3px;translate:-50% -50%;background:linear-gradient(90deg,transparent,#fff,transparent);scale:0 1;animation:line .4s .3s ease-out}@keyframes sweep{0%{rotate:110deg;scale:.6;opacity:0}35%{opacity:1}100%{rotate:-150deg;scale:1.15;opacity:0}}@keyframes line{60%{scale:1 1}100%{scale:1 0}}',
    },
    'Crown of Ruin': {
        ms: 1300, hit: 760, html: '<u></u><i></i><b></b>',
        css: 'u{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*2);height:calc(var(--size)*2);translate:-50% -50%;border-radius:50%;background:repeating-conic-gradient(var(--color) 0 5deg,transparent 5deg 30deg);mask:radial-gradient(transparent 44%,#000 46%,#000 66%,transparent 70%);animation:close .8s ease-in forwards}i{left:var(--to-x);top:var(--to-y);width:var(--size);height:calc(var(--size)*.6);translate:-50% -420%;clip-path:polygon(0 100%,0 15%,25% 55%,50% 0,75% 55%,100% 15%,100% 100%);background:linear-gradient(#fff,var(--color));opacity:0;animation:drop .75s ease-in forwards}b{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*2.4);height:calc(var(--size)*2.4);translate:-50% -50%;border-radius:50%;background:radial-gradient(#fff,var(--color) 30%,transparent 68%);opacity:0;animation:blast .5s .72s ease-out}@keyframes close{0%{scale:1.6;rotate:0deg;opacity:0}40%{opacity:1}100%{scale:.3;rotate:200deg;opacity:0}}@keyframes drop{30%{opacity:1}99%{translate:-50% -50%;opacity:1}100%{opacity:0}}@keyframes blast{0%{scale:.1;opacity:1}100%{scale:1;opacity:0}}',
    },
    'House of Spades': {
        ms: 1150, hit: 620, html: '<i></i><i></i><i></i><i></i><i></i><i></i><b></b>',
        css: 'i{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*.3);height:calc(var(--size)*.44);margin:calc(var(--size)*-.22) 0 0 calc(var(--size)*-.15);border-radius:4px;background:radial-gradient(circle at 50% 50%,var(--color) 0 22%,transparent 24%),#fff;box-shadow:0 0 14px var(--color);opacity:0;rotate:calc(var(--n)*60deg);animation:deal 1s cubic-bezier(.6,0,.9,.4)}i:nth-child(1){--n:0}i:nth-child(2){--n:1}i:nth-child(3){--n:2}i:nth-child(4){--n:3}i:nth-child(5){--n:4}i:nth-child(6){--n:5}b{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*1.8);height:calc(var(--size)*1.8);translate:-50% -50%;background:conic-gradient(from 45deg,#fff 0 4deg,transparent 4deg 86deg,#fff 86deg 94deg,transparent 94deg 176deg,#fff 176deg 184deg,transparent 184deg 266deg,#fff 266deg 274deg,transparent 274deg 356deg,#fff 356deg);filter:drop-shadow(0 0 10px var(--color));opacity:0;animation:cut .4s .6s ease-out}@keyframes deal{0%{transform:translateY(calc(var(--size)*-1.5)) rotate(0);opacity:0}25%{opacity:1}60%{transform:translateY(calc(var(--size)*-1)) rotate(360deg);opacity:1}75%,100%{transform:translateY(0) rotate(400deg);opacity:0}}@keyframes cut{0%{scale:.2;opacity:1}100%{scale:1.2;opacity:0}}',
    },
    'Red Creek Farewell': {
        ms: 1200, hit: 680, html: '<i></i><b></b><u></u>',
        css: 'i{left:0;top:0;width:12px;height:36px;margin:-18px 0 0 -6px;border-radius:3px;background:linear-gradient(#ffe08a 0 12%,#b5302a 12%);box-shadow:0 -6px 12px #ffd24a;animation:toss .68s linear forwards}b{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*2.6);height:calc(var(--size)*2.6);translate:-50% -50%;border-radius:50%;background:radial-gradient(#fff,#ffd24a 22%,var(--color) 42%,#7a1c0a 58%,transparent 70%);opacity:0;animation:boom .5s .66s ease-out}u{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*2);height:calc(var(--size)*2);translate:-50% -50%;border:4px solid #fff;border-radius:50%;opacity:0;animation:boom .45s .7s ease-out}@keyframes toss{0%{transform:translate(var(--from-x),var(--from-y)) rotate(0)}100%{transform:translate(var(--to-x),var(--to-y)) rotate(900deg);opacity:1}}@keyframes boom{0%{scale:.1;opacity:1}100%{scale:1.1;opacity:0}}',
    },
    'Lantern of the Lost': {
        ms: 1250, hit: 700, html: '<b></b><i></i><i></i><i></i><i></i>',
        css: 'b{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*2.2);height:calc(var(--size)*2.2);translate:-50% -50%;border-radius:50%;background:radial-gradient(transparent 20%,var(--color) 45%,transparent 70%);opacity:0;animation:hush 1.2s ease-in}i{left:var(--to-x);top:var(--to-y);width:calc(var(--size)*.24);height:calc(var(--size)*.5);translate:-50% -50%;border-radius:50% 50% 50% 50%/70% 70% 30% 30%;background:linear-gradient(transparent,var(--color) 55%,#fff);filter:blur(1px);opacity:0;animation:rise .9s ease-in-out}i:nth-of-type(1){margin-left:calc(var(--size)*-.6)}i:nth-of-type(2){margin-left:calc(var(--size)*-.2);animation-delay:.12s}i:nth-of-type(3){margin-left:calc(var(--size)*.2);animation-delay:.24s}i:nth-of-type(4){margin-left:calc(var(--size)*.6);animation-delay:.34s}@keyframes hush{0%{scale:1.5;opacity:0}58%{scale:.5;opacity:1}100%{scale:1.3;opacity:0}}@keyframes rise{0%{transform:translateY(calc(var(--size)*.7));opacity:0}45%{opacity:1}100%{transform:translateY(calc(var(--size)*-.9));opacity:0}}',
    },
    'Arrow Volley': {
        ms: 950, hit: 430, html: '<i></i><i></i><i></i><i></i><i></i><i></i><i></i>',
        css: 'i{left:var(--to-x);top:var(--to-y);width:4px;height:70px;translate:-50% -650%;rotate:10deg;background:linear-gradient(transparent,#f1dfb8 70%,#fff);opacity:0;animation:fall .4s ease-in}i:nth-child(1){margin-left:-46px}i:nth-child(2){margin-left:-28px;animation-delay:.12s}i:nth-child(3){margin-left:-12px;animation-delay:.05s}i:nth-child(4){margin-left:4px;animation-delay:.2s}i:nth-child(5){margin-left:20px;animation-delay:.09s}i:nth-child(6){margin-left:36px;animation-delay:.28s}i:nth-child(7){margin-left:50px;animation-delay:.16s}@keyframes fall{15%{opacity:1}85%{opacity:1}100%{translate:-50% -50%;opacity:0}}',
    },
};

export const TEAMS = [
    { members: ['SirIdle', 'Mira'], name: 'Starlit Crescent', target: 'enemies', effect: 'Moon Cleave' },
    { members: ['Noct', 'Ash'], name: 'Frozen Bullet', target: 'enemy', effect: 'ice' },
    { members: ['SirIdle', 'Mira', 'Noct', 'Ash'], name: 'The Last Page', target: 'enemy', effect: 'together' },
];
