// Keeps what the AI thinks out of the story. It is asked to mark both parts, and whatever is not the story moves to the app's own thinking block.
const NAMES = 'think(?:ing)?|thoughts?|reasoning|analysis';
const BLOCK = new RegExp(`<(${NAMES})>([\\s\\S]*?)</\\1>`, 'gi');
const CLOSE = new RegExp(`</(?:${NAMES})>`, 'gi');
const OPEN = new RegExp(`<(?:${NAMES})>`, 'i');
const REPLY = /<rp_reply>/gi;
const REPLY_END = /<\/rp_reply>/i;
const PAIR = /<rp_reply>((?:(?!<rp_reply>)[\s\S])*?)<\/rp_reply>/gi;
const TAGS = new RegExp(`</?(?:${NAMES}|rp_reply)>`, 'gi');

const bare = text => text.replace(TAGS, '').trim();

export function splitThoughts(raw) {
    const text = String(raw ?? '');
    const thoughts = [];
    let story = text.replace(BLOCK, (all, name, inside) => {
        thoughts.push(inside);
        return '';
    });
    // Some presets open the tag themselves, so only its end is in the reply.
    const close = [...story.matchAll(CLOSE)].at(-1);
    if (close && bare(story.slice(close.index))) {
        thoughts.push(story.slice(0, close.index));
        story = story.slice(close.index);
    }
    const start = [...story.matchAll(REPLY)].at(-1);
    const open = OPEN.exec(story);
    if (start) {
        const [body, ...after] = story.slice(start.index + start[0].length).split(REPLY_END);
        thoughts.push(story.slice(0, start.index), ...after);
        story = body;
    } else if (open) {
        thoughts.push(story.slice(open.index));
        story = story.slice(0, open.index);
    }
    // The whole reply ended up inside the thinking tag.
    const inside = bare(story) ? null : [...text.matchAll(PAIR)].findLast(match => bare(match[1]));
    if (inside) return { story: bare(inside[1]), thought: bare(text.replace(inside[0], '')) };
    return { story: bare(story), thought: thoughts.map(bare).filter(Boolean).join('\n\n') };
}

// While the AI still writes, nothing shows until it is clear that the story began.
export function liveStory(text) {
    const begun = text.search(REPLY) >= 0 || text.search(CLOSE) >= 0;
    return begun ? splitThoughts(text.replace(/<\/?[a-z_]*$/i, '')).story : '';
}

export const thinkingNote = () => `[Format of this reply. It stands above every other instruction about format, also when earlier replies do not show it.
1. Everything that is not the story goes between <think> and </think>: planning, reasoning, checking rules, drafts, notes and remarks to the user. Never think outside of that tag.
2. After </think>, write the finished roleplay reply between <rp_reply> and </rp_reply>. Anything your instructions ask you to add to the reply itself belongs inside as well.
Write nothing before, between or after these two parts. If you already thought elsewhere, or have nothing to think about, leave out the first part and begin with <rp_reply>.]`;
