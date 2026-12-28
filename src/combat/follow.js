// What a friend's screen does in both kinds of fight: it takes in what the host sends, checks it, and shows one thing after another.
import { button } from '../dom.js';
import { playStory, playTrack } from '../music.js';
import { getSettings } from '../settings.js';
import { createDesk } from './desk.js';
import { createMomentView } from './moments.js';
import { askMotion } from './motion.js';
import { readCover, readEffects, readFightLook, readPicture, readSong, readState } from './wire.js';

// "send(kind, value)" reaches the host. "onEnd" hears that the fight is decided. "onNews" runs whenever something new is about to be shown.
export function createFollower(source, { mode, screen, buttonClass, send, onEnd, onNews = () => {}, signal }) {
    const pictures = new Map();
    const desk = createDesk({ send, signal });
    const moments = createMomentView({ root: screen.root, youId: source.youId, send, signal });
    let look = readFightLook(null, mode);
    let effects = new Map();
    let raw = null;
    let state = null;
    let themed = false;
    let queue = Promise.resolve();
    let behind = 0;

    const leave = () => button(buttonClass, 'fa-xmark', 'Leave', screen.close);
    const read = () => readState(raw, { mode, players: source.players, pictures, look, effects });

    function apply(value) {
        const isFirst = !state;
        raw = value;
        state = read();
        if (isFirst) screen.chat.paint([...state.party, ...state.enemies]);
        return state;
    }

    // Something new means that the host is further along, so whatever is being shown now is cut short.
    function enqueue(task) {
        screen.hurry();
        moments.close();
        onNews();
        behind += 1;
        queue = queue.then(() => {
            behind -= 1;
            return signal.aborted ? null : task();
        }).catch(error => console.warn('[Reading Room] Could not show a part of the fight', error));
    }

    function endTheme() {
        if (themed) playStory();
        themed = false;
    }

    function showCover(cover) {
        if (!cover) {
            screen.hideCover();
            return;
        }
        if (cover.ended) {
            endTheme();
            onEnd();
        }
        screen.showCover(cover.heading, cover.text, leave());
    }

    function showPicture(value) {
        const { id, picture } = readPicture(value);
        if (!id || !picture.avatar) return;
        pictures.set(id, picture);
        if (!state) return;
        state = read();
        const unit = state.enemies.find(item => item.id === id);
        if (unit) screen.repaint(unit);
    }

    const hears = {
        scene(value) {
            look = readFightLook(value?.look, mode);
            effects = readEffects(value?.effects);
        },
        state: value => enqueue(() => screen.render(apply(value))),
        cover: value => enqueue(() => showCover(readCover(value))),
        moment: value => enqueue(() => moments.show(value)),
        // These two belong to a question that may still be open, so they do not wait in line.
        pushed: moments.pushed,
        settled: moments.settled,
        track(value) {
            const song = readSong(value);
            if (!song || !getSettings().music.on) return;
            playTrack(song);
            themed = true;
        },
    };

    return {
        desk, enqueue, apply, endTheme,
        getState: () => state,
        isBehind: () => behind > 0,
        // "more" holds what only this kind of fight listens to.
        start(more) {
            Object.assign(hears, more);
            screen.open();
            enqueue(async () => {
                await askMotion({ showCover: screen.showCover, buttonClass, setCalm: screen.setCalm });
                if (signal.aborted) return;
                screen.showCover('Joining the fight', 'Catching up with your friends...', leave());
                // Until now the host does not wait for this player.
                send('enter');
            });
            return {
                hear(kind, value) {
                    if (signal.aborted) return;
                    if (kind.startsWith('picture ')) showPicture(value);
                    else if (Object.hasOwn(hears, kind)) hears[kind](value);
                },
                // The fight stopped before it was decided.
                stop(text) {
                    // Closes an open choice, which would otherwise wait for the host forever.
                    desk.hear(null);
                    enqueue(() => {
                        endTheme();
                        screen.showCover('The fight is over', text, leave());
                    });
                },
                close: screen.close,
            };
        },
    };
}
