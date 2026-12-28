// Opens a room for friends, or finds the room that belongs to a code.
import { canEncrypt, createPair, openCode, seal, unseal } from './crypto.js';
import { createLink } from './link.js';
import { createRelay } from './relay.js';

const HELLO_MS = 2000;
const FIND_MS = 25000;
const MAX_LINKS = 12;
const LINGER_MS = 1000;

function checkSupport() {
    if (!canEncrypt()) throw new Error('Rooms need a secure page. Open the app through https or on localhost.');
}

// "onLink" gets a connection for everyone who knows the code. Letting them into the room is up to the caller.
export async function hostRoom(code, { onLink, onState = () => {}, direct = true }) {
    checkSupport();
    const room = await openCode(code);
    const links = new Map();
    const greeted = new Map();

    async function greet({ id, shown }) {
        if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) || typeof shown !== 'string') return;
        if (!greeted.has(id)) {
            if (links.size >= MAX_LINKS) return;
            greeted.set(id, (async () => {
                const pair = await createPair();
                const key = await pair.join(shown, room.salt);
                const link = createLink({ id, key, isHost: true, direct, viaRelay: bytes => relay.publish(`${room.topic}/${id}`, bytes) });
                links.set(id, link);
                link.onState(state => { if (state.closed) links.delete(id); });
                onLink(link);
                return { shown, reply: { hello: id, shown: pair.shown } };
            })());
        }
        try {
            const known = await greeted.get(id);
            if (known.shown === shown && links.has(id)) relay.publish(`${room.topic}/${id}`, await seal(room.key, 'host', known.reply));
        } catch {
            greeted.delete(id);
        }
    }

    const relay = createRelay(`${room.topic}/host`, {
        onState,
        async onMessage(bytes) {
            const hello = await unseal(room.key, 'friend', bytes);
            if (hello?.hello) greet({ id: hello.hello, shown: hello.shown });
            // Only the friend it belongs to has the key, so the others simply ignore it.
            else links.forEach(link => link.receive(bytes));
        },
    });

    return {
        close() {
            links.forEach(link => link.close());
            setTimeout(() => relay.close(), LINGER_MS);
        },
    };
}

export async function joinRoom(code, { signal, onState = () => {}, direct = true } = {}) {
    checkSupport();
    const room = await openCode(code);
    signal?.throwIfAborted();
    const pair = await createPair();
    const id = crypto.randomUUID().replaceAll('-', '');
    let link = null;

    return new Promise((resolve, reject) => {
        const hello = async () => relay.publish(`${room.topic}/host`, await seal(room.key, 'friend', { hello: id, shown: pair.shown }));
        const stop = () => {
            clearInterval(again);
            clearTimeout(limit);
            signal?.removeEventListener('abort', cancel);
        };
        const fail = error => {
            stop();
            relay.close();
            reject(error);
        };
        const cancel = () => fail(signal.reason);

        let joining = false;
        const relay = createRelay(`${room.topic}/${id}`, {
            onState(open) {
                onState(open);
                if (open && !link) hello();
            },
            async onMessage(bytes) {
                if (link) return link.receive(bytes);
                if (joining) return;
                const answer = await unseal(room.key, 'host', bytes);
                if (answer?.hello !== id || joining) return;
                joining = true;
                try {
                    const key = await pair.join(answer.shown, room.salt);
                    link = createLink({ id, key, isHost: false, direct, viaRelay: data => relay.publish(`${room.topic}/host`, data) });
                } catch {
                    joining = false;
                    return;
                }
                link.onState(state => { if (state.closed) setTimeout(() => relay.close(), LINGER_MS); });
                stop();
                resolve(link);
            },
        });
        const again = setInterval(hello, HELLO_MS);
        const limit = setTimeout(() => fail(new Error(relay.isOpen()
            ? 'No open room was found with that code. Check the code, and ask the host to keep the room open.'
            : 'The meeting point could not be reached. Check your internet connection.')), FIND_MS);
        signal?.addEventListener('abort', cancel, { once: true });
    });
}
