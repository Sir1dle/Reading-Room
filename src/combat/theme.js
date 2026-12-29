// Picks the music for a boss fight before it starts. Shared by both kinds of fight.
import { button, el } from '../dom.js';
import { inApp } from '../host.js';
import { onMusic, pauseMusic, playStory, playTrack, readTrack } from '../music.js';
import { getSettings } from '../settings.js';
import { findFavourites, findTheme } from '../theme-search.js';

const CHECK_MS = 500;
// What was found or picked for a boss since the app was opened, so another fight with them does not search again.
const known = new Map();
const keyOf = ({ name, from = '', world = '' }) => [name, from, world].join('|').toLowerCase();

// "options" are the closest songs that were found. The host can listen to each of them first.
function askForSong(who, options, { showCover, buttonClass, isClosed }) {
    const { name } = who;
    return new Promise(resolve => {
        let heard = false;
        const input = el('input');
        input.placeholder = 'Paste a SoundCloud link';
        input.setAttribute('aria-label', 'SoundCloud link');
        const problem = el('p');
        problem.setAttribute('role', 'status');
        const play = button(buttonClass, 'fa-play', 'Play this song', () => {});
        play.type = 'submit';
        const songRow = track => {
            const listen = button(buttonClass, 'fa-headphones', 'Listen', () => {
                if (listen.dataset.on) {
                    pauseMusic();
                    return;
                }
                heard = true;
                playTrack(track);
            });
            return { track, listen, node: el('div', 'rm-song', el('span', '', track.title), listen, button(buttonClass, 'fa-check', 'Use this', () => finish(track))) };
        };
        let songs = options.map(songRow);
        const rows = el('div', 'rm-songs', ...songs.map(({ node }) => node));
        rows.hidden = !songs.length;
        const fans = button(buttonClass, 'fa-heart', 'Fan favourites', async () => {
            fans.disabled = true;
            try {
                const found = await findFavourites(who, step => { problem.textContent = step; });
                const added = found.map(track => songs.find(song => song.track.url === track.url) ?? songRow(track));
                songs = [...added, ...songs.filter(song => !added.includes(song))];
                rows.replaceChildren(...songs.map(({ node }) => node));
                rows.hidden = !songs.length;
                rows.scrollTop = 0;
                problem.textContent = found.length ? `The top ${found.length === 1 ? 'song is what fans pick' : `${found.length} songs are what fans pick`} for ${name}.` : 'No fan favourites found. You can paste your own link.';
                fans.hidden = found.length > 0;
            } catch (error) {
                console.warn('[Reading Room] Could not look up fan favourites', error);
                problem.textContent = error.message || 'The search did not work.';
            }
            fans.disabled = false;
        });
        fans.hidden = !inApp();
        const stopHearing = onMusic(({ track, playing, loading, problem: trouble }) => {
            for (const song of songs) {
                const isOn = heard && track?.url === song.track.url && (playing || loading);
                song.listen.dataset.on = isOn ? '1' : '';
                song.listen.querySelector('span').textContent = isOn ? 'Stop' : 'Listen';
            }
            if (heard && trouble) problem.textContent = trouble;
        });
        const watch = setInterval(() => { if (isClosed()) finish(null); }, CHECK_MS);
        function finish(track) {
            clearInterval(watch);
            stopHearing();
            if (heard && !track) playStory();
            resolve(track);
        }
        const form = el('form', 'rm-ask', rows, input, problem,
            el('div', 'rm-ask-actions', fans, play, button(buttonClass, 'fa-forward', 'Fight without music', () => finish(null))));
        form.addEventListener('submit', async event => {
            event.preventDefault();
            play.disabled = true;
            problem.textContent = 'Checking the link...';
            try {
                const track = await readTrack(input.value);
                if (!isClosed()) finish(track);
            } catch (error) {
                problem.textContent = error.message;
                play.disabled = false;
            }
        });
        if (songs.length) showCover(`Is this ${name}'s music?`, 'I could not find a theme that is surely theirs. These come closest. Pick one, see what fans pick, or paste your own link.', form);
        else showCover(`No theme for ${name}`, 'Add a song yourself, or skip and fight without one.', form);
        if (!songs.length && !document.activeElement?.closest('.rk-chat')) input.focus();
    });
}

// The music for a boss who changed form. Null keeps what is playing, which is also what a song the host picked gets.
export async function phaseTheme({ name, form, from = '', world = '' }) {
    const { on, boss, findBoss } = getSettings().music;
    return on && !boss && findBoss && inApp() ? (await findTheme({ name: `${name} (${form})`, from, world })).track : null;
}

// Resolves with whether a theme is now playing. "isClosed" tells whether the player left while a song was being looked up.
// "onTrack" hears which song it became.
export async function startTheme(enemies, { showCover, buttonClass, isClosed, world = '', onTrack = () => {} }) {
    const { on, boss: chosen, findBoss } = getSettings().music;
    const boss = enemies.find(enemy => enemy.kind === 'boss');
    if (!on || !boss) return false;

    const who = { name: boss.name, from: boss.picture?.from ?? '', world };
    let track = chosen ?? known.get(keyOf(who));
    let options = [];
    if (!track && findBoss && inApp()) {
        let skipped = false;
        const step = el('span', '', `Looking up who ${boss.name} is...`);
        const skip = new Promise(resolve => {
            showCover('Finding the music', step, button(buttonClass, 'fa-forward', 'Skip', () => {
                skipped = true;
                resolve({});
            }));
        });
        const search = findTheme(who, text => { step.textContent = text; }).catch(error => {
            console.warn('[Reading Room] Could not look up a boss theme', error);
            return {};
        });
        ({ track = null, options = [] } = await Promise.race([search, skip]));
        if (skipped) return false;
    }
    if (isClosed()) return false;
    track ??= await askForSong(who, options, { showCover, buttonClass, isClosed });
    if (!track || isClosed()) return false;
    if (!chosen) known.set(keyOf(who), track);
    playTrack(track);
    onTrack(track);
    return true;
}
