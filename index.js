import { pickFight } from './src/combat/picker.js';
import { chatFight } from './src/combat/session.js';
import { isChatOpen } from './src/host.js';
import { playStory, stopMusic } from './src/music.js';
import { openChatStory } from './src/story/start.js';
import { openJoin, openRoom } from './src/ui.js';
import { refreshStoryNote } from './src/world.js';

function menuButton(id, iconName, text, onClick) {
    const button = document.createElement('div');
    button.id = id;
    button.className = 'list-group-item flex-container flexGap5 interactable';
    button.tabIndex = 0;
    button.setAttribute('role', 'button');

    const icon = document.createElement('div');
    icon.className = `fa-solid ${iconName} extensionsMenuExtensionButton`;
    const label = document.createElement('span');
    label.textContent = text;
    button.append(icon, label);

    button.addEventListener('click', onClick);
    return button;
}

function openStoryScreen() {
    try {
        openChatStory();
    } catch (error) {
        globalThis.toastr?.info(error.message, 'The Reading Room');
    }
}

const ENTRIES = [
    ['reading_room_open', 'fa-book-open', 'The Reading Room', openRoom],
    ['reading_room_join', 'fa-door-open', 'Join a friend\'s room', openJoin],
    ['reading_room_story', 'fa-feather', 'Play this chat in the Reading Room', openStoryScreen],
    ['reading_room_fight', 'fa-hand-fist', 'Start a fight from this chat', () => pickFight(chatFight)],
];

function addMenuButtons() {
    if (document.getElementById('reading_room_open')) return true;
    const menu = document.getElementById('extensionsMenu');
    if (!menu) return false;
    menu.append(...ENTRIES.map(entry => menuButton(...entry)));
    return true;
}

function addPanelSection() {
    if (document.getElementById('reading_room_panel')) return true;
    const column = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (!column) return false;

    const title = document.createElement('b');
    title.textContent = 'The Reading Room';
    const arrow = document.createElement('div');
    arrow.className = 'inline-drawer-icon fa-solid fa-circle-chevron-down down';
    const header = document.createElement('div');
    header.className = 'inline-drawer-toggle inline-drawer-header';
    header.append(title, arrow);

    const content = document.createElement('div');
    content.className = 'inline-drawer-content';
    content.append(...ENTRIES.map(([id, iconName, text, onClick]) => {
        const button = document.createElement('div');
        button.id = `${id}_panel`;
        button.className = 'menu_button menu_button_icon interactable';
        button.style.width = '100%';
        button.tabIndex = 0;
        button.setAttribute('role', 'button');
        const icon = document.createElement('i');
        icon.className = `fa-solid ${iconName}`;
        const label = document.createElement('span');
        label.textContent = id === 'reading_room_open' ? 'Open the waiting room' : text;
        button.append(icon, label);
        button.addEventListener('click', onClick);
        return button;
    }));

    const drawer = document.createElement('div');
    drawer.id = 'reading_room_panel';
    drawer.className = 'inline-drawer';
    drawer.append(header, content);
    column.append(drawer);
    return true;
}

function addEntries() {
    const inMenu = addMenuButtons();
    const inPanel = addPanelSection();
    return inMenu && inPanel;
}

const context = globalThis.SillyTavern?.getContext?.();
const events = context?.eventTypes ?? context?.event_types;
if (events?.CHAT_CHANGED) {
    context.eventSource.on(events.CHAT_CHANGED, () => {
        refreshStoryNote();
        if (isChatOpen()) playStory();
        else stopMusic();
    });
}

// The app can build its menus after this file has run, so keep looking until both are there.
if (!addEntries()) {
    const watcher = new MutationObserver(() => {
        if (addEntries()) watcher.disconnect();
    });
    watcher.observe(document.documentElement, { childList: true, subtree: true });
}
