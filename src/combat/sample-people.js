// Pretend friends for the previews. In a real session these pictures are everyone's own persona pictures.
import { setPicture } from '../pictures.js';

const art = (path, artist, id) => ({
    src: `https://cdn.donmai.us/360x360/${path}.jpg`, art: `https://cdn.donmai.us/720x720/${path}.webp`, artist, page: `https://safebooru.donmai.us/posts/${id}`,
});
const player = (id, name, shape, { src, art: big, artist, page }) => ({ id, name, shape, avatar: src, art: big, credit: { artist, page } });

export const KING = art('2f/ab/2fabe309572e707d108bc8c3a6751619', 'silverheather', 8176235);
export const showSamplePeople = () => setPicture('The King', KING);

export const SAMPLE_PLAYERS = [
    player('siridle', 'SirIdle', 'human', art('f7/e6/f7e6fee1de6a29e97a4dfc24cb387c8c', 'mariowalll7', 12785710)),
    player('mira', 'Mira', 'hood', art('58/ae/58ae41c7732cf26d6eb47db6defdf1bb', 'shinima', 12702495)),
    player('noct', 'Noct', 'outlaw', art('1b/61/1b61c1623e9a6131bfa243288e25ac3b', 'gonza (kimura01)', 12811643)),
    player('ash', 'Ash', 'knight', art('7e/7a/7e7a37732c894462acdb7c6891316b65', 'ushiwaka', 12577355)),
];
