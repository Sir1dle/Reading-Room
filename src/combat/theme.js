// Picks the music for a boss fight before it starts. Shared by both kinds of fight.
import { button, el } from '../dom.js';
import { inApp } from '../host.js';
import { findTheme, playTrack, readTrack } from '../music.js';
import { getSettings } from '../settings.js';

function askForSong(name, { showCover, buttonClass }) {
    return new Promise(resolve => {
        const input = el('input');
        input.placeholder = 'Paste a SoundCloud link';
        input.setAttribute('aria-label', 'SoundCloud link');
        const problem = el('p');
        problem.setAttribute('role', 'status');
        const play = button(buttonClass, 'fa-play', 'Play this song', () => {});
        play.type = 'submit';
        const form = el('form', 'rm-ask', input, problem, el('div', 'rm-ask-actions', play, button(buttonClass, 'fa-forward', 'Fight without music', () => resolve(null))));
        form.addEventListener('submit', async event => {
            event.preventDefault();
            play.disabled = true;
            problem.textContent = 'Checking the link...';
            try {
                resolve(await readTrack(input.value));
            } catch (error) {
                problem.textContent = error.message;
                play.disabled = false;
            }
        });
        showCover(`No theme for ${name}`, 'Add a song yourself, or skip and fight without one.', form);
        if (!document.activeElement?.closest('.rk-chat')) input.focus();
    });
}

// Resolves with whether a theme is now playing. "isClosed" tells whether the player left while a song was being looked up.
// The music for a boss who changed form. Null keeps what is playing, which is also what a song the host picked gets.
export async function phaseTheme({ name, form, world = '' }) {
    const { on, boss, findBoss } = getSettings().music;
    return on && !boss && findBoss && inApp() ? findTheme({ name: `${name} (${form})`, world }) : null;
}

// "onTrack" hears which song it became.
export async function startTheme(enemies, { showCover, buttonClass, isClosed, world = '', onTrack = () => {} }) {
    const { on, boss: chosen, findBoss } = getSettings().music;
    const boss = enemies.find(enemy => enemy.kind === 'boss');
    if (!on || !boss) return false;

    let track = chosen;
    if (!track && findBoss && inApp()) {
        let skipped = false;
        const skip = new Promise(resolve => {
            showCover('Finding the music', `Looking for ${boss.name}'s theme...`, button(buttonClass, 'fa-forward', 'Skip', () => {
                skipped = true;
                resolve(null);
            }));
        });
        const search = findTheme({ name: boss.name, world }).catch(error => {
            console.warn('[Reading Room] Could not look up a boss theme', error);
            return null;
        });
        track = await Promise.race([search, skip]);
        if (skipped) return false;
    }
    if (isClosed()) return false;
    track ??= await askForSong(boss.name, { showCover, buttonClass });
    if (!track || isClosed()) return false;
    playTrack(track);
    onTrack(track);
    return true;
}
