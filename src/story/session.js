// Runs a shared roleplay: turns, the AI's replies, and the stats that follow each reply. "chat" is the real chat or a sample one.
import { applyFate } from '../fate.js';
import { createGames } from '../games/games.js';
import { isOn } from '../ideas.js';
import { text as oneLine } from '../reply.js';
import { noteCardKind } from '../pictures.js';
import { getSettings, saveSettings } from '../settings.js';
import { createArrivals } from './arrival.js';
import { foundSecrets, readBook, shownBook, writePages } from './codex.js';
import { createWills, isFarewell, isGone, openFall } from './farewell.js';
import { writeNotes } from './notes.js';
import { createPast, MAX_TOPIC, pastMessage } from './past.js';
import { OWN_WAY, pathVote } from './paths.js';
import { answerFear, scaredNow } from './phobia.js';
import { createQuotes } from './quotes.js';
import { realmNews, shownRealm } from './realm.js';
import { repeatsIn } from './repeats.js';
import { newSecrets } from './secrets.js';
import { applyDeeds, countedDeeds, driven, fightDeeds, planDeed, selfNews } from './self.js';
import { createSkip, skipMessage } from './skip.js';
import { createSplit, describeGroup, has, planSplit, reunion, splitMessage, splitPrompt } from './split.js';
import { createSummary } from './summary.js';
import { editAttribute, editBar, readTracker, trackerPrompt } from './tracker.js';
import { isInCourt } from './trial.js';
import { createTurns } from './turns.js';
import { createVotes } from './votes.js';
import { createWhispers } from './whisper.js';
import { createWrap } from './wrap.js';

const MAX_SHOWN = 1500;
// Notes that only make sense for a reply to the whole party. "Who is playing" is written anew for each group.
const NOT_APART = ['party', 'arrival', 'paths', 'skip', 'split'];
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function createStory({ players, youId, chat, world = null }) {
    const listeners = new Set();
    const settings = getSettings().story;
    const games = createGames(players, { onChange: playersChanged });
    const { isOut } = games;
    const nameOf = id => players.find(player => player.id === id)?.name ?? '';
    // Whether the character of this player is dead.
    const isDead = id => isGone(current(), nameOf(id));
    const turns = createTurns(players, { order: settings.order, isOut, isQuiet: isDead });
    const wills = createWills(chat.wills);
    const host = players.find(player => player.host) ?? players[0];
    const state = { live: '', problem: '', tracker: chat.slot()?.read() ?? chat.trackerBefore(), tracking: false, statsProblem: '', fightResult: '', fighting: false, achievements: [], decision: '', refused: '' };
    // Two votes can run side by side: where the story goes, and a change to a message.
    const paths = createVotes(players, { isOut });
    const changes = createVotes(players, { isOut });
    // A challenge to a duel, which only the one who was challenged answers.
    const duels = createVotes(players, { isOut });
    let startDuel = null;
    // How much time the group skips.
    const skips = createVotes(players, { isOut });
    const skip = createSkip({ players, votes: skips, isOut, isDead, onChange: () => { emit(); replyIfReady(); }, onDone: passTime });
    // The time that was skipped, for the next reply and for the last one.
    let skipped = '';
    let toldSkip = '';
    // Asking for a flashback, which only the one who was asked answers, and the flashback itself.
    const recalls = createVotes(players, { isOut });
    const past = createPast({ players, store: chat.past, onChange: () => { emit(); replyIfReady(); }, onDone: remember });
    const quotes = createQuotes({ players, store: chat.quotes, messages: () => chat.messages(), onChange: () => emit() });
    // The flashbacks the next reply hears about for the first time, and those of the last one.
    let recalled = [];
    let toldRecall = [];
    // Whether the party splits up, and the two scenes while it is.
    const splits = createVotes(players, { isOut });
    const split = createSplit({ players, store: chat.apart, isOut, isDead, ask: writeApart, format: text => chat.format(text), onChange: () => emit(), onDone: keepApart, onBack: meetAgain });
    // What the next reply hears about the split, and what the last one did.
    let reunited = null;
    let toldReunited = null;
    const whispers = createWhispers(chat.whispers);
    const wrote = name => Boolean(chat.pages?.messages().some(message => same(message.name, name)) || chat.messages().some(message => same(message.name, name)));
    const arrivals = createArrivals({
        players, isRunning: chat.messages().some(message => message.player),
        wasHere: name => wrote(name) || Boolean(state.tracker?.people.some(person => same(person.name, name))),
    });
    // The choices that were put to the vote last, and what the last reply was told.
    let offered = '';
    let toldDecision = '';
    // The fight the last reply was about, needed again when that reply is written anew.
    let toldFight = '';
    // What a lost fight cost, and the same for the fight the last reply was about.
    let fate = null;
    let toldFate = null;
    // How it ended for each enemy, kept the same way.
    let endings = [];
    let toldEndings = [];
    // What fights and buttons did to the players, kept the same way.
    let deeds = [];
    let toldDeeds = [];
    // How often each player had to face their phobia since the story was opened.
    const scares = new Map();
    let pending = Promise.resolve();
    let scan = 0;
    let closed = false;

    // A reply that is written again can find the same secret again. That is only announced once.
    function announce(found) {
        for (const { name, about } of found) {
            if (!state.achievements.some(item => item.name === name)) state.achievements.push({ n: state.achievements.length + 1, name, about });
        }
    }

    const emit = () => { if (!closed) listeners.forEach(listener => listener()); };
    function scare(id) {
        scares.set(id, (scares.get(id) ?? 0) + 1);
        emit();
    }
    const earlierBook = () => (isOn('codex') && settings.stats ? readBook(chat.trackersBefore?.() ?? []) : []);
    // The book is only put together again when a page was added or taken out.
    let bookFrom = [];
    let book = [];
    function fullBook() {
        if (!isOn('codex') || !settings.stats) return [];
        const from = [...chat.trackersBefore?.() ?? [], chat.slot()?.read()].filter(Boolean);
        if (from.length !== bookFrom.length || from.some((tracker, index) => tracker !== bookFrom[index])) {
            bookFrom = from;
            book = readBook(from);
        }
        return book;
    }
    const summary = createSummary({
        pages: chat.pages, onChange: emit,
        canRun: () => !closed && isOn('summary') && turns.state.phase === 'writing' && !state.tracking && !state.fighting,
    });
    const wrap = createWrap({
        players, pages: chat.pages, store: chat.sessions, onChange: emit,
        ask: prompt => chat.sessions.ask(prompt),
        past: () => (isOn('summary') ? summary.text() : ''),
        canRun: () => !closed && Boolean(chat.sessions) && turns.state.phase === 'writing' && !state.fighting && !skip.view() && !past.view() && !split.isRunning(),
    });
    const facts = tracker => ({ letters: settings.stats ? wills.opened(tracker) : [], session: wrap.latest(), summary: isOn('summary') ? summary.text() : '', players, book: fullBook(), hostName: host.name, posted: turns.state.posted, tracker: settings.stats ? tracker : null, fightResult: state.fightResult, decision: state.decision, skip: skipped, whispers: whispers.told(), past: past.all(), recalled, reunited, arrivals: arrivals.list(), repeats: isOn('repeats') ? repeatsIn(chat.messages()) : [] });
    // The stats with everything that happened since the last reply.
    function current() { return settings.stats ? applyDeeds(state.tracker, deeds) : null; }
    const notes = () => writeNotes(facts(current()), settings.notesOff);

    // Every reply and every swipe keeps its own stats, so going back to an older swipe also brings its stats back.
    function track() {
        const slot = chat.slot();
        if (!settings.stats || !slot) return pending;
        const mine = ++scan;
        const earlier = chat.trackerBefore();
        const before = applyDeeds(earlier, toldDeeds);
        const known = earlierBook();
        const lost = toldFate;
        const fought = Boolean(toldFight);
        const ended = toldEndings;
        const decision = toldDecision;
        const apart = toldReunited?.scenes ?? '';
        state.tracking = true;
        state.statsProblem = '';
        emit();
        pending = (async () => {
            try {
                const reply = await chat.ask(trackerPrompt({ story: chat.story(), card: chat.card(), players, before, world, book: known, past: isOn('trials') && isInCourt(before) && isOn('summary') ? summary.text() : '', apart }));
                const tracker = writePages(applyFate(readTracker(reply, { players, before, decision, fought }), lost), { before, book: known, players, endings: ended });
                if (closed) return;
                noteCardKind(tracker.card);
                slot.write(tracker);
                if (mine === scan) {
                    state.tracker = tracker;
                    announce(newSecrets(tracker.secrets, before?.secrets));
                    announce(foundSecrets(tracker, known));
                    announce(realmNews(tracker, before));
                    announce(selfNews(tracker, earlier));
                    scaredNow(tracker).forEach(name => scare(players.find(player => same(player.name, name))?.id));
                    offerPaths();
                }
            } catch (error) {
                if (mine === scan) state.statsProblem = `The stats were not updated. ${error.message || ''}`.trim();
            }
            if (mine !== scan) return;
            state.tracking = false;
            emit();
            summary.nudge({ retry: true });
        })();
        return pending;
    }

    // Puts the choices of the last reply to the vote. They stay as they are while the players write.
    function offerPaths() {
        const slot = chat.slot();
        if (closed || split.isRunning() || (!slot && isOn('paths'))) return;
        const choices = isOn('paths') && settings.stats ? slot.read()?.paths ?? [] : [];
        const key = choices.length ? JSON.stringify([chat.messages().length, choices]) : '';
        if (key === offered) return;
        offered = key;
        state.decision = '';
        paths.cancel();
        if (!key) return;
        const vote = pathVote(choices);
        paths.start(vote).then(winner => {
            if (offered !== key || !winner || winner === OWN_WAY) return;
            state.decision = vote.options.find(({ id }) => id === winner).text;
            emit();
        });
    }

    async function write(action, factsFor) {
        if (turns.state.phase !== 'writing') return;
        changes.cancel();
        duels.cancel();
        recalls.cancel();
        splits.cancel();
        skip.clear();
        wrap.resume();
        state.refused = '';
        const { posted } = turns.state;
        turns.setPhase('replying');
        state.problem = '';
        state.live = '';
        let replied = false;
        try {
            await pending;
            if (chat.pages?.isShared()) await summary.idle();
            if (closed) return;
            const sent = writeNotes({ ...facts(current()), posted, ...factsFor() }, settings.notesOff);
            chat.setNotes(sent.map(note => ({ ...note, text: note.on ? note.text : '' })));
            replied = await action(text => {
                state.live = text;
                emit();
            });
            if (!replied) state.problem = 'The AI did not reply. Your messages are still here, so you can try again.';
        } catch (error) {
            state.problem = error.message || 'The AI could not reply.';
        } finally {
            chat.setNotes([]);
            state.live = '';
            if (!closed) turns.setPhase('writing');
            if (!replied) turns.state.posted = posted;
        }
        if (replied && !closed) {
            track();
            if (!settings.stats) summary.nudge({ retry: true });
        }
        emit();
    }

    const reply = () => {
        // A reply would tear the flashback apart. It can be stopped first. A party that is split up gets its replies elsewhere.
        if (past.view() || split.isRunning() || skip.hurry()) return undefined;
        // Whoever has not voted by now leaves it to the others.
        paths.close();
        return write(answer, () => ({}));
    };
    async function answer(onText) {
        const replied = await chat.reply(onText);
        if (replied) {
            toldDecision = state.decision;
            state.decision = '';
            toldFight = state.fightResult;
            state.fightResult = '';
            toldFate = fate;
            fate = null;
            toldEndings = endings;
            endings = [];
            toldDeeds = deeds;
            deeds = [];
            toldSkip = skipped;
            skipped = '';
            toldRecall = recalled;
            recalled = [];
            toldReunited = reunited;
            reunited = null;
            arrivals.done();
        }
        return replied;
    }

    // What everyone did in between becomes part of the chat, and then the AI goes on after it.
    async function passTime(time, told) {
        try {
            for (const { player, text } of told) {
                await chat.post(player, skipMessage(time, text));
                turns.posted(player.id);
            }
            skipped = time;
        } catch (error) {
            state.problem = `The time skip did not work. ${error.message || ''}`.trim();
        }
        if (closed) return;
        skip.clear();
        if (skipped) reply();
    }

    // What both agreed on becomes part of the chat. Returns whether it is there.
    async function remember(memory, id) {
        const player = players.find(item => item.id === id);
        if (!player || closed) return false;
        try {
            await chat.post(player, pastMessage(memory));
        } catch (error) {
            state.problem = `The flashback was not added to the story. ${error.message || ''}`.trim();
            return false;
        }
        recalled = [...recalled, memory.title];
        turns.lookAgain();
        return true;
    }

    // The next part of the scene of one group.
    async function writeApart(group, others) {
        // The stats of the last reply have to be there first.
        await pending;
        const world = await chat.apart.world();
        const tracker = current();
        const notes = writeNotes(facts(tracker), settings.notesOff).filter(note => note.on && note.text && !NOT_APART.includes(note.id)).map(note => note.text);
        return chat.apart.ask(splitPrompt({ group, others, players, card: world, story: chat.story(), notes, moved: driven(tracker).filter(name => has(group.who, name)) }));
    }

    // The scene of one group becomes part of the chat, in the name of someone who was there.
    async function keepApart(group) {
        const player = players.find(({ name }) => has(group.who, name)) ?? { name: group.who[0] };
        await chat.post(player, splitMessage(group));
    }

    // Everyone is back. The AI brings the two groups together, unless nothing happened in between.
    function meetAgain(groups) {
        if (!groups.length) {
            sync();
            return;
        }
        const wrote = groups.flatMap(({ lines }) => lines.map(({ who }) => who));
        players.filter(({ name }) => has(wrote, name)).forEach(({ id }) => turns.posted(id));
        if (!isOn('split')) return;
        reunited = reunion(groups);
        reply();
    }

    // Something the whole group is in the middle of. Only one such thing runs at a time.
    const isGroupBusy = () => Boolean(changes.state.vote || duels.state.vote || recalls.state.vote || splits.state.vote || skip.view() || past.view() || split.isRunning());

    // During a fight with friends the AI is busy with it, so the story waits. It also waits while a change is being voted on.
    // Someone whose character is dying gets the time to say goodbye.
    const isSomeoneDying = () => players.some(player => !player.away && openFall(current(), player.name));
    const replyIfReady = () => { if (!closed && !state.fighting && !wrap.view() && !isGroupBusy() && turns.isEveryoneReady() && !isSomeoneDying()) reply(); };
    const isFree = player => Boolean(player && players.includes(player) && !player.away && !isOut(player.id) && !isDead(player.id));

    // Players only ever fight each other when both want to.
    async function challenge(byId, foeId) {
        const [by, foe] = [byId, foeId].map(id => players.find(player => player.id === id));
        const canStart = () => !closed && isOn('duel') && turns.state.phase === 'writing' && !state.fighting && isFree(by) && isFree(foe);
        if (by === foe || !startDuel || !canStart() || isGroupBusy()) return;
        state.refused = '';
        const answer = await duels.start({
            kind: 'duel', title: `${by.name} challenges ${foe.name} to a duel.`, about: 'It only happens if both want it. Nobody dies, and the story goes on from how it ends.', by: byId, fallback: 'no', voters: [foeId],
            options: [{ id: 'yes', text: 'Accept' }, { id: 'no', text: 'Refuse' }],
        });
        if (closed) return;
        if (answer === 'no') state.refused = `${foe.name} did not accept the duel with ${by.name}.`;
        if (answer === 'yes' && canStart()) {
            try {
                startDuel([byId, foeId]);
            } catch (error) {
                state.problem = `The duel did not start. ${error.message || ''}`.trim();
            }
        }
        emit();
        replyIfReady();
    }

    // A scene from the past needs both of them. The dead can be in it, because back then they were alive.
    async function askPast(byId, otherId, about) {
        const [by, other] = [byId, otherId].map(id => players.find(player => player.id === id));
        const title = oneLine(about, MAX_TOPIC);
        const isHere = player => Boolean(player && players.includes(player) && !player.away && !isOut(player.id));
        const canStart = () => !closed && isOn('flashbacks') && past.canPlay() && turns.state.phase === 'writing' && !state.fighting && !wrap.view() && !isSomeoneDying() && isHere(by) && isHere(other);
        if (!title || by === other || !canStart() || isGroupBusy()) return;
        state.refused = '';
        const answer = await recalls.start({
            kind: 'past', title: `${by.name} wants to play a flashback with ${other.name}.`, about: `${title}\nThe others watch. It becomes part of the story once both agree on it.`, by: byId, fallback: 'no', voters: [otherId],
            options: [{ id: 'yes', text: 'Play it' }, { id: 'no', text: 'Not now' }],
        });
        if (closed) return;
        if (answer === 'no') state.refused = `${other.name} did not want to play the flashback with ${by.name}.`;
        if (answer === 'yes' && canStart()) past.begin(title, [byId, otherId]);
        emit();
        replyIfReady();
    }

    // Anyone may suggest to split up. The whole group decides.
    async function askSplit(byId, wanted) {
        const by = players.find(player => player.id === byId);
        const isHere = player => !player.away && !isOut(player.id);
        const canStart = groups => !closed && isOn('split') && split.canPlay() && turns.state.phase === 'writing' && !state.fighting && !wrap.view() && !isSomeoneDying()
            && groups.every(({ who }) => players.some(player => isHere(player) && has(who, player.name)));
        const groups = planSplit(wanted, players);
        if (!by || !groups || !canStart(groups) || isGroupBusy()) return;
        state.refused = '';
        const vote = splits.start({
            kind: 'split', title: `${by.name} wants to split the party.`, about: `${groups.map(describeGroup).join('\n')}\nEach group plays its own scene and does not see that of the other until everyone is back.`, by: byId, fallback: 'no',
            options: [{ id: 'yes', text: 'Split up' }, { id: 'no', text: 'Stay together' }],
        });
        splits.cast(byId, splits.state.vote.n, 'yes');
        const answer = await vote;
        if (closed) return;
        if (answer === 'no') state.refused = 'The party stays together.';
        if (answer === 'yes' && canStart(groups)) {
            // Where to go is decided with this.
            paths.cancel();
            offered = '';
            state.decision = '';
            state.problem = '';
            split.begin(groups);
        }
        emit();
        replyIfReady();
    }

    // Someone joined, left or stepped away, or something happened at a side game. When only they were not ready, the others do not have to wait any longer.
    function playersChanged() {
        arrivals.refresh();
        games.refresh();
        turns.refresh();
        paths.refresh();
        changes.refresh();
        if (duels.state.vote && !isFree(players.find(player => player.id === duels.state.vote.by))) duels.cancel();
        duels.refresh();
        skips.refresh();
        skip.refresh();
        if (recalls.state.vote && !players.some(player => player.id === recalls.state.vote.by && !player.away)) recalls.cancel();
        recalls.refresh();
        past.refresh();
        if (splits.state.vote && !players.some(player => player.id === splits.state.vote.by && !player.away)) splits.cancel();
        splits.refresh();
        split.refresh();
        replyIfReady();
    }

    // Shows the stats that belong to the message that is now last.
    function sync() {
        if (turns.state.phase !== 'writing') return;
        const tracker = chat.slot()?.read() ?? chat.trackerBefore();
        if (!state.tracking) {
            state.tracker = tracker;
            offerPaths();
        }
        summary.nudge();
        emit();
    }

    const another = () => {
        paths.cancel();
        return write(onText => chat.another(onText), () => ({ book: earlierBook(), tracker: settings.stats ? applyDeeds(chat.trackerBefore(), toldDeeds) : null, fightResult: toldFight, decision: toldDecision, skip: toldSkip, recalled: toldRecall, reunited: toldReunited, arrivals: arrivals.told() }));
    };

    async function swipe(step) {
        if (turns.state.phase !== 'writing') return;
        scan += 1;
        state.tracking = false;
        await chat.swipe(step);
        sync();
    }

    // The stats go back to those of the message that is then last.
    async function remove(id) {
        if (turns.state.phase !== 'writing') return;
        const last = chat.messages().at(-1);
        if (last?.id === id) {
            if (!last.player) {
                toldFate = null;
                toldEndings = [];
                toldDeeds = [];
                toldSkip = '';
                recalled = [...toldRecall, ...recalled];
                toldRecall = [];
                reunited = toldReunited ?? reunited;
                toldReunited = null;
                arrivals.undo();
            }
            scan += 1;
            state.tracking = false;
        }
        state.problem = '';
        try {
            await chat.remove(id);
        } catch (error) {
            state.problem = `The message was not deleted. ${error.message || ''}`.trim();
        }
        sync();
    }

    async function edit(id, text) {
        if (turns.state.phase !== 'writing') return;
        state.problem = '';
        try {
            await chat.edit(id, text);
        } catch (error) {
            state.problem = `The message was not changed. ${error.message || ''}`.trim();
        }
        sync();
    }

    // What a wish of a player comes down to, or null when it makes no sense.
    function planChange(byId, { kind, id, step, text = '' }) {
        const messages = chat.messages();
        const index = messages.findIndex(item => item.id === id);
        const message = messages[index];
        if (!message) return null;
        const isLast = index === messages.length - 1;
        const author = message.player ? players.find(player => same(player.name, message.name)) : null;
        const own = author?.id === byId;
        if (kind === 'edit') {
            const words = text.trim();
            if (!words || words === message.raw) return null;
            return { message, own, voters: author ? [author.id] : null, title: `change a message of ${message.name}`, about: words, run: () => edit(id, words) };
        }
        if (kind === 'delete') {
            // Taking back what you just wrote bothers nobody, but older messages are part of the story.
            const fresh = messages.slice(index).every(item => item.player);
            return { message, own: own && fresh, title: own ? 'delete a message of their own' : `delete a message of ${message.name}`, about: message.raw, run: () => remove(id) };
        }
        if (!isLast || message.player) return null;
        if (kind === 'another') return { message, title: 'have the last reply written again', about: '', run: another };
        const next = message.swipe + step;
        if (kind !== 'swipe' || Math.abs(step) !== 1 || next < 0 || next >= message.swipes) return null;
        return { message, title: `go to version ${next + 1} of the last reply`, about: '', run: () => swipe(step) };
    }

    // Runs a change at once, or after the group agreed to it.
    async function change(byId, wish) {
        const by = players.find(player => player.id === byId);
        const voting = isOn('votes');
        if (!by || turns.state.phase !== 'writing' || isGroupBusy() || (!voting && !by.host)) return;
        const plan = planChange(byId, wish);
        if (!plan) return;
        // Only the author can agree to this, so without them there is nobody to ask.
        const author = plan.voters && players.find(player => player.id === plan.voters[0]);
        if (voting && !plan.own && author?.away) {
            state.problem = `${author.name} is away and has to agree to that change first.`;
            emit();
            return;
        }
        const others = players.filter(player => !player.away && player.id !== byId);
        if (voting && !plan.own && others.length) {
            // Someone who left cannot be asked anymore, so then it is up to the group.
            const vote = changes.start({
                kind: 'change', title: `${by.name} wants to ${plan.title}.`, about: plan.about.slice(0, MAX_SHOWN), by: byId, fallback: 'no', voters: plan.voters,
                options: [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }],
            });
            changes.cast(byId, changes.state.vote.n, 'yes');
            const agreed = await vote === 'yes';
            // The message may have changed in the app while everyone was voting.
            const now = chat.messages().find(item => item.id === plan.message.id);
            if (closed || !agreed || now?.raw !== plan.message.raw || now.swipe !== plan.message.swipe) {
                replyIfReady();
                return;
            }
            turns.lookAgain();
        }
        await plan.run();
    }

    const shownVote = vote => ({ ...vote, voters: vote.voters ?? players.map(player => player.id) });
    const ballots = { path: paths, change: changes, duel: duels, skip: skips, past: recalls, split: splits };

    function correct(change) {
        if (!state.tracker) return;
        state.tracker = change(state.tracker);
        chat.slot()?.write(state.tracker);
        emit();
    }

    const forget = [turns.subscribe(emit), chat.onChange(sync), paths.subscribe(emit), changes.subscribe(emit), duels.subscribe(emit), skips.subscribe(emit), recalls.subscribe(emit), splits.subscribe(emit)];
    // Switched off, the scenes of a split are not lost: they go into the chat.
    const endSplit = () => { if (split.isRunning() && !isOn('split')) split.end(); };
    endSplit();
    offerPaths();
    summary.nudge();

    return {
        players, youId, state, turns, settings, notes,
        messages: () => chat.messages(),
        subscribe(listener) {
            listeners.add(listener);
            listener();
        },
        async post(id, text) {
            const value = text.trim();
            const player = players.find(item => item.id === id);
            if (!value || !player || !turns.canPost(id) || split.isRunning()) return false;
            await chat.post(player, value);
            turns.posted(id);
            return true;
        },
        ready(id) {
            if (split.isRunning()) return;
            turns.toggleReady(id);
            replyIfReady();
        },
        playersChanged, reply, change,
        // The side games, as one player may see them.
        hasGames: () => isOn('games'),
        tables: (id = youId) => games.view(id),
        isOut,
        play(id, wish) { if (isOn('games')) games.wish(id, wish); },
        // Whether every player may ask for changes, and not only the host.
        canAsk: () => isOn('votes'),
        votes: () => ({ list: [duels.state.vote, changes.state.vote, skips.state.vote, recalls.state.vote, splits.state.vote, paths.state.vote].filter(Boolean).map(shownVote), decision: state.decision, refused: state.refused }),
        hasSkip: () => isOn('skip'),
        skipping: () => skip.view(),
        skip(id, wish) {
            if (isOn('skip')) skip.wish(id, wish, !closed && turns.state.phase === 'writing' && !state.fighting && !wrap.view() && !isGroupBusy() && !isSomeoneDying());
        },
        hasPast: () => isOn('flashbacks') && past.canPlay(),
        past: () => past.view(),
        // "wish" is { do, to, text, n }.
        // A player pins a line to the quote wall or takes one down.
        quote: (id, wish) => quotes.wish(id, wish),
        recall(id, wish) {
            if (!isOn('flashbacks')) return;
            if (wish.do === 'ask') askPast(id, wish.to, wish.text);
            else past.wish(id, wish);
        },
        hasSplit: () => isOn('split') && split.canPlay(),
        // The split as this player may see it, or null. "part" is what they do in it: { do, groups, text }.
        split: (id = youId) => split.view(id),
        part(id, wish) {
            if (!isOn('split')) return;
            if (wish.do === 'ask') askSplit(id, wish.groups);
            if (wish.do === 'say') split.say(id, wish.text);
            if (wish.do === 'ready') split.ready(id);
            if (wish.do === 'hurry' && id === host.id) split.hurry(id);
            if (wish.do === 'back') split.back(id);
            if (wish.do === 'end' && id === host.id) split.end();
        },
        // Only the two of them ever get to see it.
        whisper(id, to, value) { if (whispers.say(nameOf(id), nameOf(to), value)) emit(); },
        arrive(id, value) { if (arrivals.answer(id, value)) emit(); },
        canDuel: () => isOn('duel') && Boolean(startDuel),
        challenge,
        // "start" opens the duel at the host and throws when it cannot.
        onDuel(start) { startDuel = start; },
        // What another fight left for the next reply stays.
        duelEnded(result, fight = null) {
            state.fightResult = [state.fightResult, result].filter(Boolean).join('\n\n');
            if (fight && settings.stats) deeds = [...deeds, ...countedDeeds(fightDeeds(fight, null, current()).deeds)];
            wrap.logFight(result);
            emit();
        },
        vote(id, kind, n, option) {
            if (Object.hasOwn(ballots, kind)) ballots[kind].cast(id, n, option);
        },
        callOff(id) {
            for (const votes of [changes, duels, skips, recalls, splits]) if (id === host.id || id === votes.state.vote?.by) votes.cancel();
        },
        // An idea was switched on or off.
        ideasChanged() {
            if (!isOn('votes')) changes.cancel();
            if (!isOn('duel')) duels.cancel();
            if (!isOn('skip')) skip.clear();
            if (!isOn('flashbacks')) {
                recalls.cancel();
                past.clear();
            }
            if (!isOn('split')) {
                splits.cancel();
                endSplit();
            }
            if (!isOn('games')) {
                games.clear();
                playersChanged();
            }
            if (!wrap.isActive()) wrap.resume();
            summary.nudge({ retry: true });
            sync();
        },
        // The end of a session: what everyone sees of it, or null.
        wrap: () => wrap.view(),
        canWrap: () => wrap.canBegin(),
        beginWrap: () => wrap.begin(),
        retryWrap: () => wrap.retry(),
        writeDiary: (id, line) => wrap.write(id, line),
        resume() {
            wrap.resume();
            emit();
            replyIfReady();
        },
        hasSummary: () => isOn('summary'),
        summary: { ...summary, retry: () => summary.nudge({ retry: true, now: true }) },
        // What everyone may read, and for the host's own use the whole book with the looks that find pictures and lines.
        hasCodex: () => isOn('codex') && settings.stats,
        codex: () => shownBook(fullBook()),
        // What the world remembers of the party, one part for each idea that is on.
        realm: () => [...(settings.stats ? [...shownRealm(current()), ...wills.page(current())] : []), ...past.page(), ...quotes.page(), ...wrap.book()],
        isDead,
        // The letter others only read once this player's character is dead.
        writeWill(id, letter) {
            if (settings.stats && nameOf(id) && wills.write(nameOf(id), letter, current())) emit();
        },
        current,
        // What only this player may know.
        own: (id = youId) => ({ whispers: whispers.own(nameOf(id)), asksEntrance: arrivals.asks(id), asksFear: isOn('phobias') && players.some(player => player.id === id && !player.answered), scares: scares.get(id) ?? 0, ...(settings.stats ? wills.own(current(), nameOf(id)) : {}) }),
        scare,
        answerFear(id, fear) {
            const who = players.find(player => player.id === id);
            if (!who || !isOn('phobias')) return;
            answerFear(who, fear);
            emit();
        },
        // A player answers an offer or swears an oath.
        act(id, wish) {
            const who = players.find(player => player.id === id)?.name;
            const deed = who && settings.stats ? planDeed(current(), who, wish) : null;
            if (!deed) return;
            deeds = [...deeds, deed];
            emit();
            if (isFarewell(deed.kind)) replyIfReady();
        },
        fullBook,
        format: text => chat.format(text),
        canTrack: () => settings.stats && !state.tracking && turns.state.phase === 'writing' && Boolean(chat.slot()),

        stop: () => chat.stop(),
        track,
        setBar: (name, bar, value) => correct(tracker => editBar(tracker, name, bar, value)),
        setAttribute: (name, attribute, value) => correct(tracker => editAttribute(tracker, name, attribute, value)),
        fightEnded(result, cost = null, ends = [], done = []) {
            deeds = [...deeds, ...countedDeeds(done)];
            state.fightResult = result;
            wrap.logFight(result);
            fate = cost;
            endings = ends;
            emit();
        },
        setFighting(fighting) {
            state.fighting = fighting;
            if (fighting) {
                wrap.resume();
                skip.clear();
                recalls.cancel();
                splits.cancel();
            }
            emit();
            if (fighting) return;
            replyIfReady();
            summary.nudge();
        },
        save(changes) {
            Object.assign(settings, changes);
            saveSettings();
            if (changes.order) turns.setOrder(changes.order);
            emit();
        },
        close() {
            closed = true;
            summary.close();
            wrap.close();
            scan += 1;
            paths.cancel();
            changes.cancel();
            duels.cancel();
            recalls.cancel();
            splits.cancel();
            skip.clear();
            past.clear();
            split.close();
            forget.forEach(stop => stop());
            listeners.clear();
            chat.setNotes([]);
            chat.close?.();
        },
    };
}
