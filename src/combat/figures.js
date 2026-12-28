// Pixel portraits for fighters who have no profile picture of their own.
const BODY = '<path class="b" d="M4 100Q9 74 35 68L42 58H58L65 68Q91 74 96 100Z"/>';
const HEAD = '<path class="b" d="M34 36Q34 62 50 66Q66 62 66 36Q66 20 50 20Q34 20 34 36Z"/>';
const EYES = '<path class="e" d="M39 43L47 46L40 47ZM61 43L53 46L60 47Z"/>';
const SIZE = 48;

const SHAPES = {
    human: `${BODY}${HEAD}<path class="h" d="M29 46Q25 12 51 11Q76 12 71 46L66 33L60 40L53 29L45 40L38 31Z"/>${EYES}`,
    king: `${BODY}<path class="h" d="M27 62Q24 24 50 21Q76 24 73 62L66 70V36H34V70Z"/>${HEAD}<path class="c" d="M31 28L27 7L40 18L50 3L60 18L73 7L69 28Z"/>${EYES}`,
    knight: `${BODY}<path class="h" d="M50 12Q62-2 82 8Q68 10 60 20Z"/><path class="b" d="M30 58V34Q30 12 50 11Q70 12 70 34V58L50 68Z"/><path class="e" d="M35 39H48V43H35ZM52 39H65V43H52Z"/><path class="l" d="M50 13V66"/>`,
    hood: `${BODY}<path class="h" d="M21 72Q20 24 50 6Q80 24 79 72Q65 62 50 66Q35 62 21 72Z"/><path class="v" d="M34 58Q32 32 50 26Q68 32 66 58Q50 66 34 58Z"/>${EYES}`,
    beast: '<path class="b" d="M2 100Q12 66 30 58H70Q88 66 98 100Z"/><path class="h" d="M18 8L37 25Q50 20 63 25L82 8L79 45Q72 60 62 68L50 84L38 68Q28 60 21 45Z"/><path class="e" d="M30 40L45 47L32 48ZM70 40L55 47L68 48Z"/><path class="t" d="M41 66L44 75L47 68ZM59 66L56 75L53 68Z"/>',
    undead: `${BODY}<path class="t" d="M27 38Q27 12 50 12Q73 12 73 38Q73 51 65 55V67H35V55Q27 51 27 38Z"/><path class="v" d="M33 37Q40 30 46 38Q44 48 36 47ZM67 37Q60 30 54 38Q56 48 64 47ZM50 47L46 54H54ZM42 58V67M50 58V67M58 58V67"/><circle class="e" cx="40" cy="40" r="2.6"/><circle class="e" cx="60" cy="40" r="2.6"/>`,
    outlaw: `${BODY}${HEAD}<path class="h" d="M8 31Q30 24 33 24L37 5Q50 11 63 5L67 24Q70 24 92 31Q70 38 50 38Q30 38 8 31Z"/><path class="c" d="M34 50Q50 56 66 50L62 66L50 72L38 66Z"/>${EYES}`,
};

export const SHAPE_NAMES = Object.keys(SHAPES);

function mix(color, other, amount) {
    const channel = (value, at) => parseInt(value.slice(at, at + 2), 16);
    return `rgb(${[1, 3, 5].map(at => Math.round(channel(color, at) * amount + channel(other, at) * (1 - amount))).join(',')})`;
}

export async function drawPortrait(shape, color) {
    const css = `.b{fill:${mix(color, '#15101c', 0.38)}}.h{fill:${mix(color, '#1c1524', 0.72)}}.c{fill:${mix(color, '#ffffff', 0.75)}}.e{fill:#fff}.v{fill:#070508}.t{fill:#e9e2d2}.l{stroke:${color};stroke-width:3}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 100 100"><style>${css}</style><rect width="100" height="100" fill="${mix(color, '#08060c', 0.16)}"/><circle cx="50" cy="44" r="38" fill="${mix(color, '#08060c', 0.3)}"/>${SHAPES[shape] ?? SHAPES.human}</svg>`;
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL();
}
