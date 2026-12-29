// The tab with the extra ideas, each with its own switch.
import { select, toggle } from './controls.js';
import { button, el } from './dom.js';
import { getAdaptive, getOption, GROUPS, IDEAS, isAdaptive, isOn, setIdea, setOption, STEPS } from './ideas.js';
import { getSettings, saveSettings } from './settings.js';
import { explain } from './tags.js';
import { refreshStoryNote } from './world.js';

// "onIdeas" hears that something changed, so friends can be told.
export function ideasTab({ onIdeas = () => {} }) {
    const settings = getSettings();
    const list = el('div', 'rr-details');

    function useLevels() {
        settings.leveling = true;
        saveSettings();
        refreshStoryNote();
    }

    function flip(id, on) {
        setIdea(id, on);
        if (id === 'difficulty' && on) useLevels();
    }

    function ideaView({ id, name, about, options }) {
        const node = el('div', 'rr-job rr-idea', el('div', 'rr-idea-name', toggle(name, isOn(id), on => {
            flip(id, on);
            changed();
            list.querySelector(`[data-idea="${id}"] input`)?.focus();
        }), explain(button('rr-icon', 'fa-circle-question', `What ${name} does`, () => {}), { name, about })));
        node.dataset.idea = id;
        if (!isOn(id)) return node;
        if (options) {
            const note = el('p', 'rr-hint');
            const tell = () => {
                const now = id === 'difficulty' && isAdaptive() ? ` The next fight is ${STEPS.find(([step]) => step === getAdaptive())[1]}.` : '';
                note.textContent = options.find(([option]) => option === getOption(id))[2] + now;
            };
            tell();
            node.append(select(`${name} setting`, getOption(id), options.map(([value, label]) => ({ value, label })), option => {
                setOption(id, option);
                tell();
                onIdeas();
            }), note);
        }
        if (id === 'difficulty') {
            node.append(settings.leveling ? el('p', 'rr-hint', 'It uses the levels from the Levels tab.')
                : el('div', '', el('p', 'rr-hint', 'Leveling is off, so only the setting above counts, not how strong an enemy is.'), button('rr-button', 'fa-ranking-star', 'Turn on leveling', () => {
                    useLevels();
                    draw();
                })));
        }
        return node;
    }

    function draw() {
        const all = IDEAS.every(({ id }) => isOn(id));
        list.replaceChildren(
            ...(IDEAS.length > 1 ? [button('rr-button', all ? 'fa-toggle-off' : 'fa-toggle-on', all ? 'All off' : 'All on', () => {
                IDEAS.forEach(({ id }) => flip(id, !all));
                changed();
            })] : []),
            ...GROUPS.flatMap(group => {
                const ideas = IDEAS.filter(idea => idea.group === group);
                return ideas.length ? [el('h3', '', group), ...ideas.map(ideaView)] : [];
            }));
    }

    function changed() {
        draw();
        onIdeas();
    }

    draw();
    return { node: el('div', 'rr-tab-body', el('p', 'rr-hint', 'Extras for everyone in the room. Friends see which ones are on. Changes count from the next reply or the next fight.'), list), draw };
}
