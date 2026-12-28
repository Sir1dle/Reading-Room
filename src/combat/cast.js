// Sends what happens in the host's fight to the friends in it. Without a table there is nobody to tell, and everything here does nothing.
import { ART, packPicture } from '../net/clean.js';
import { whenPainted } from '../pictures.js';
import { packEvent, packState, packWaves } from './wire.js';

export function createCast(table, mode) {
    let combat = null;
    const pictured = new Set();

    const stateFor = id => packState(combat.state, mode, id);
    const each = (kind, make) => table?.ids().slice(1).forEach(id => table.send(kind, make(id), id));

    async function tellPicture(id, { avatar, art }) {
        const isOpen = ART.test(avatar);
        const src = isOpen ? avatar : await packPicture(art || avatar);
        if (src) table.keep(`picture ${id}`, () => ({ id, avatar: src, art: isOpen && ART.test(art) ? art : src }));
    }

    function tellPictures() {
        for (const enemy of combat.state.enemies) {
            // Everyone already has the pictures of the players.
            if (enemy.kind === 'player' || pictured.has(enemy.id)) continue;
            pictured.add(enemy.id);
            if (enemy.avatar) tellPicture(enemy.id, enemy);
            else whenPainted(enemy, painted => tellPicture(enemy.id, painted));
        }
    }

    // How the fight looks. Told again whenever the AI changed something about it.
    function scene() {
        if (!table) return;
        table.keep('scene', () => ({ look: combat.state.look, effects: Object.fromEntries(combat.state.effects) }));
        tellPictures();
    }

    return {
        scene,
        // For an enemy who looks different now.
        picture(enemy) {
            if (table) tellPicture(enemy.id, enemy);
        },
        begin(started) {
            combat = started;
            if (!table) return;
            scene();
            table.keep('state', stateFor);
            table.keep('cover', () => null);
        },
        state: () => each('state', stateFor),
        // "text" can be a function when not everyone gets to read the same.
        cover: (heading, text, ended = false) => table?.keep('cover', id => ({ heading, text: typeof text === 'function' ? text(id) : text, ended })),
        track: track => table?.keep('track', () => track),
        say: lines => table?.send('say', { lines }),
        // The turn-based fight shows what the AI told last all the time, and keeps a log.
        story: text => table?.keep('story', () => ({ text })),
        log: lines => table?.send('log', { lines }),
        event: event => each('event', id => ({ event: packEvent(event), state: stateFor(id) })),
        speak: (speeches, lines) => table?.send('speak', { speeches: speeches.map(({ unit, text, voice }) => ({ unitId: unit.id, text, voice })), lines }),
        bars: attackers => table?.send('bars', { attackers: attackers.map(({ id, team }) => ({ id, team })) }),
        dodge: (waves, seconds) => table?.send('dodge', { waves: packWaves(waves), seconds }),
        hits: (index, results, isFirst) => each('hits', id => ({ index, isFirst, results: results.map(({ unit, amount, fell }) => ({ unitId: unit.id, amount, fell })), state: stateFor(id) })),
    };
}
