// No repeats: finds phrases the AI used in more than one of its latest replies, and tells it to stop. This needs no request of its own.
const REPLIES = 20;
const MIN_WORDS = 4;
const MAX_WORDS = 16;
const MAX_PHRASES = 12;
const COMMON = new Set('about above after again against almost along already also although always another around away back been before behind being below between both came come could does doing done down each either else even ever every from going gone have having here hers herself himself into itself just like made make many might more most much must near never next once only onto other over quite rather really same seem seemed several shall should since some something still such than that their theirs them themselves then there these they thing this those though through toward towards under until upon very want well went were what when where whether which while whom whose will with within without would your yours yourself didn\'t doesn\'t don\'t wasn\'t isn\'t couldn\'t wouldn\'t hadn\'t can\'t won\'t they\'re you\'re it\'s that\'s'.split(' '));

// Status lines, tables and other fixed formats are meant to look the same each time.
const isFormat = line => /[|={}]|^\s*[[#>]|^[\s*_-]*[\p{L}\d ]{1,24}[*_]*:/u.test(line);

function piecesOf(raw) {
    return String(raw ?? '')
        .replace(/```[\s\S]*?(?:```|$)/g, '\n')
        .replace(/<(details|style|script)\b[\s\S]*?<\/\1>/gi, '\n')
        .replace(/<[^>]*>/g, ' ')
        .replace(/[\u2018\u2019]/g, '\'')
        .split('\n').filter(line => !isFormat(line))
        .flatMap(line => line.split(/[.!?\u2026"\u201c\u201d*:;()\u2014]+/))
        .map(piece => piece.match(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu) ?? []);
}

// "replies" are the texts the AI wrote, oldest first. The phrases it used most come first.
export function findRepeats(replies) {
    const pieces = replies.slice(-REPLIES).map(piecesOf);
    // A capital letter in the middle of a sentence is a name, and names have to come back.
    const names = new Set(pieces.flat().flatMap(words => words.slice(1).filter(word => /^\p{Lu}/u.test(word)).map(word => word.toLowerCase())));
    const says = word => word.length > 3 && !COMMON.has(word) && !names.has(word) && !names.has(word.replace(/'s$/, ''));
    const found = new Map();
    pieces.forEach((reply, at) => {
        for (const piece of reply) {
            const words = piece.map(word => word.toLowerCase());
            for (let from = 0; from < words.length; from++) {
                for (let size = MIN_WORDS; size <= MAX_WORDS && from + size <= words.length; size++) {
                    const phrase = words.slice(from, from + size).join(' ');
                    if (!found.has(phrase)) found.set(phrase, new Set());
                    found.get(phrase).add(at);
                }
            }
        }
    });
    const repeated = [...found].map(([phrase, used]) => ({ words: phrase.split(' '), phrase, times: used.size })).filter(({ words, times }) => {
        const strong = words.filter(says).length;
        // Short phrases happen by chance, so they have to come back more often.
        return times >= 3 ? strong >= 2 : times === 2 && words.length >= 5 && strong >= 2;
    }).sort((a, b) => b.words.length - a.words.length || b.times - a.times);
    const taken = new Set();
    const kept = [];
    for (const item of repeated) {
        const parts = item.words.slice(MIN_WORDS - 1).map((word, at) => item.words.slice(at, at + MIN_WORDS).join(' '));
        // Another cut of a phrase that is already on the list.
        if (parts.some(part => taken.has(part))) continue;
        parts.forEach(part => taken.add(part));
        kept.push(item);
    }
    return kept.sort((a, b) => b.times - a.times).slice(0, MAX_PHRASES).map(({ phrase }) => phrase);
}

// The notes are written many times for the same replies, so the last answer is kept.
let seen = '';
let answer = [];
export function repeatsIn(messages) {
    const replies = messages.filter(message => !message.player).slice(-REPLIES).map(message => message.raw ?? message.text);
    const key = JSON.stringify(replies);
    if (key !== seen) {
        seen = key;
        answer = findRepeats(replies);
    }
    return answer;
}

export const repeatNote = ({ repeats = [] }) => (repeats.length ? `[Worn-out phrases. You used each of these in several of your latest replies:
${repeats.map(phrase => `- "${phrase}"`).join('\n')}
Do not use them again in this reply, and no lightly changed version of them either. Do not swap in another stock phrase: write what is particular to this moment and this character, or leave the line out. Do not mention this list.]` : '');
