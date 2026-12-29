// What a boss's new form brings with it on the screen: another picture and other music. The rules of it are in turns.js.
import { playTrack } from '../music.js';
import { findPicture } from '../pictures.js';
import { phaseTheme } from './theme.js';

// "isThemed" tells whether boss music is playing at all. Both arrive when they are found, and the fight does not wait for them.
export function createPhases({ screen, cast, isThemed, world, signal }) {
    let shown = null;

    async function changePicture(state, enemy, { form, picture }) {
        const look = picture ?? (enemy.picture?.from ? { ...enemy.picture, canon: true, wears: [] } : null);
        if (!look) return;
        const found = await findPicture(enemy.name, { ...look, own: Boolean(look.own || enemy.picture?.own), other: enemy.picture?.other, form: look.form || form });
        if (!found || signal.aborted || found.src === enemy.avatar || !state.enemies.includes(enemy)) return;
        Object.assign(enemy, { avatar: found.src, art: found.art, artist: found.artist, artPage: found.page });
        screen.repaint(enemy);
        screen.render(state);
        cast.picture(enemy);
    }

    async function changeMusic(state, enemy, { form }) {
        if (!isThemed()) return;
        const track = await phaseTheme({ name: enemy.name, form, from: enemy.picture?.from, world });
        if (!track || signal.aborted || state.outcome || !isThemed()) return;
        playTrack(track);
        cast.track(track);
    }

    // Called after every update of the fight.
    return function follow(state) {
        const { phase } = state;
        const enemy = state.enemies.find(unit => unit.id === phase?.enemyId);
        if (!phase || phase === shown || !enemy) return;
        shown = phase;
        for (const change of [changePicture, changeMusic]) change(state, enemy, phase).catch(error => console.warn('[Reading Room] Could not show a new form', error));
    };
}
