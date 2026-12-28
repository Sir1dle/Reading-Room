# The Reading Room

Roleplay together with friends in SillyTavern. One person hosts, and their setup runs the AI. Everyone else joins with a room code.

It is a frontend extension, so nothing in the app itself is changed. It is made for SillyTavern, TauriTavern and alternatives that keep SillyTavern's frontend, on phone, tablet and desktop.

**This is an early version.** Many of the optional ideas have only been tested with a pretend AI so far.

## What it does

- **Waiting room:** up to five players, room codes, a ready check and party chat.
- **Shared story:** everyone writes for their own character, and the host's AI answers the group.
- **Stats:** the AI keeps track of health, skills, items and relationships.
- **Fights:** a Deltarune-style mode and a turn-based mode, both playable together.
- **Ideas:** more than 50 optional extras, such as a codex, split parties, reputation, trials and side games. Each has its own switch in the waiting room, and all of them start off.

## Install

1. Download this repository as a ZIP and unpack it, or clone it.
2. Put the folder into your extensions folder and name it `Reading-Room`. In SillyTavern and TauriTavern that is `data/default-user/extensions/`.
3. Restart the app.

Everyone in a room needs the same version.

## Play

1. Open the extensions menu and pick **The Reading Room**.
2. Choose a character card and send your friends the room code.
3. Your friends pick **Join a friend's room** in the same menu and enter the code.
4. When everyone is ready, start the session.

Group chats are not supported.

## Good to know

- Players connect directly where possible. Public servers help them find each other (EMQX and HiveMQ brokers, Google and Cloudflare STUN).
- API keys you type in are saved as plain text in the app's settings. They are not sent to friends.
- What players write goes to the AI service the host uses, including phobias and private whispers when those ideas are on. Party chat does not.
- Whispers and sealed letters are saved in the host's chat file, so a host who opens that file can read them.

## Credits

- Enemy voices: made from recordings by dmochas (CC BY 4.0), Kenney (CC0) and SpritePilot (CC0). Details are in [assets/voices-credits.txt](assets/voices-credits.txt).
- Font: [Jersey 10](https://fonts.google.com/specimen/Jersey+10), SIL Open Font License.
- Deltarune is by Toby Fox. This is an unofficial fan project and contains no audio from the game.
