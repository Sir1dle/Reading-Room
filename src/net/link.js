// The connection between the host and one friend. Messages go directly between them when possible and through the relay otherwise.
// Every piece is numbered and confirmed, so nothing is lost or doubled when the route changes halfway.
import { seal, unseal } from './crypto.js';

const PIECE = 12000;
const MAX_PIECES = 400;
const MAX_AHEAD = 2000;
const TICK_MS = 1000;
const RESEND_MS = 3000;
const RESEND_COUNT = 24;
const PING_MS = 5000;
const AWAY_MS = 20000;
const GATHER_MS = 2500;
const RETRY_MS = 20000;
const MAX_TRIES = 5;
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

export function createLink({ id, key, isHost, viaRelay, direct = true }) {
    const [mine, theirs] = isHost ? ['host', 'friend'] : ['friend', 'host'];
    const listeners = { message: new Set(), state: new Set() };
    const waiting = new Map();
    const early = new Map();
    let sent = 0;
    let expected = 0;
    let pieces = [];
    let heard = Date.now();
    let pinged = 0;
    let away = false;
    let closed = false;
    let ackTimer = 0;

    let peer = null;
    let channel = null;
    let round = 0;
    let tries = 0;
    let retry = 0;

    const isDirect = () => channel?.readyState === 'open';
    const state = () => ({ away, direct: isDirect(), closed });
    const changed = () => listeners.state.forEach(listener => listener(state()));

    async function transmit(value) {
        const bytes = await seal(key, mine, value);
        if (closed && !value.bye) return;
        if (isDirect()) {
            try {
                channel.send(bytes);
                return;
            } catch {
                // Falls through to the relay.
            }
        }
        viaRelay(bytes);
    }

    function push(kind, value) {
        if (closed) return;
        const text = JSON.stringify([kind, value]);
        for (let at = 0; at < text.length; at += PIECE) {
            const piece = { n: sent++, d: text.slice(at, at + PIECE), end: at + PIECE >= text.length };
            waiting.set(piece.n, { piece, at: Date.now() });
            transmit(piece);
        }
    }

    function resend(now = Date.now(), all = false) {
        let count = 0;
        for (const entry of waiting.values()) {
            if (count >= RESEND_COUNT) return;
            if (!all && now - entry.at < RESEND_MS) continue;
            entry.at = now;
            count += 1;
            transmit(entry.piece);
        }
    }

    function finish(text) {
        let kind;
        let value;
        try {
            [kind, value] = JSON.parse(text);
        } catch {
            return;
        }
        if (kind === 'rtc') answerPeer(value);
        else listeners.message.forEach(listener => listener(value));
    }

    function takePiece(piece) {
        if (!Number.isInteger(piece.n) || typeof piece.d !== 'string') return;
        if (piece.n >= expected && piece.n < expected + MAX_AHEAD) early.set(piece.n, piece);
        while (early.has(expected)) {
            const next = early.get(expected);
            early.delete(expected);
            expected += 1;
            pieces.push(next.d);
            if (pieces.length > MAX_PIECES) return close();
            if (!next.end) continue;
            const text = pieces.join('');
            pieces = [];
            finish(text);
        }
        ackTimer ||= setTimeout(() => {
            ackTimer = 0;
            transmit({ ack: expected });
        }, 60);
    }

    async function receive(bytes) {
        const value = await unseal(key, theirs, bytes);
        if (!value || closed) return;
        heard = Date.now();
        if (away) {
            away = false;
            resend(heard, true);
            changed();
        }
        if (value.bye) return close(false);
        if (Number.isInteger(value.ack)) {
            for (const n of waiting.keys()) if (n < value.ack) waiting.delete(n);
        } else if ('n' in value) takePiece(value);
    }

    // The direct connection
    function dropPeer() {
        const old = peer;
        const hadDirect = isDirect();
        peer = null;
        channel = null;
        old?.close();
        if (closed) return;
        if (hadDirect) resend(Date.now(), true);
        changed();
    }

    function lost(which) {
        if (peer !== which || closed) return;
        dropPeer();
        if (isHost || tries >= MAX_TRIES) return;
        clearTimeout(retry);
        retry = setTimeout(callPeer, RETRY_MS);
    }

    function useChannel(which, opened) {
        opened.binaryType = 'arraybuffer';
        opened.addEventListener('open', () => {
            if (peer !== which) return;
            tries = 0;
            channel = opened;
            changed();
        });
        opened.addEventListener('message', event => receive(new Uint8Array(event.data)));
        opened.addEventListener('close', () => lost(which));
    }

    function createPeer() {
        const made = new RTCPeerConnection({ iceServers: ICE });
        made.addEventListener('connectionstatechange', () => {
            if (['failed', 'closed'].includes(made.connectionState)) lost(made);
        });
        return made;
    }

    // Waits for the addresses, so one message each way is enough to connect.
    async function describe(which, description) {
        await which.setLocalDescription(description);
        if (which.iceGatheringState !== 'complete') {
            await new Promise(resolve => {
                const timer = setTimeout(resolve, GATHER_MS);
                which.addEventListener('icegatheringstatechange', () => {
                    if (which.iceGatheringState !== 'complete') return;
                    clearTimeout(timer);
                    resolve();
                });
            });
        }
        return { type: which.localDescription.type, sdp: which.localDescription.sdp };
    }

    async function callPeer() {
        if (closed || !direct || !globalThis.RTCPeerConnection) return;
        tries += 1;
        round += 1;
        const call = round;
        const made = createPeer();
        peer = made;
        useChannel(made, made.createDataChannel('room'));
        try {
            const offer = await describe(made, await made.createOffer());
            if (peer === made) push('rtc', { call, ...offer });
        } catch {
            lost(made);
        }
        setTimeout(() => { if (peer === made && !isDirect()) lost(made); }, RETRY_MS);
    }

    async function answerPeer(value) {
        if (!direct || !globalThis.RTCPeerConnection || typeof value?.sdp !== 'string') return;
        if (!isHost) {
            if (value.type !== 'answer' || value.call !== round || !peer) return;
            const which = peer;
            await which.setRemoteDescription({ type: 'answer', sdp: value.sdp }).catch(() => lost(which));
            return;
        }
        if (value.type !== 'offer') return;
        dropPeer();
        const made = createPeer();
        peer = made;
        made.addEventListener('datachannel', event => useChannel(made, event.channel));
        try {
            await made.setRemoteDescription({ type: 'offer', sdp: value.sdp });
            const answer = await describe(made, await made.createAnswer());
            if (peer === made) push('rtc', { call: value.call, ...answer });
        } catch {
            lost(made);
        }
    }

    const tick = setInterval(() => {
        const now = Date.now();
        if (now - pinged >= PING_MS) {
            pinged = now;
            transmit({ ping: 1 });
        }
        if (!away && now - heard > AWAY_MS) {
            away = true;
            // A direct connection that went silent is no use, so the relay takes over.
            if (peer) lost(peer);
            changed();
        }
        resend(now);
    }, TICK_MS);

    function close(tell = true) {
        if (closed) return;
        closed = true;
        clearInterval(tick);
        clearTimeout(retry);
        clearTimeout(ackTimer);
        const end = () => dropPeer();
        // The goodbye gets a moment to leave before the connection goes.
        if (tell) transmit({ bye: 1 }).then(() => setTimeout(end, 300));
        else end();
        changed();
        Object.values(listeners).forEach(set => set.clear());
    }

    if (!isHost) callPeer();

    return {
        id, state, receive,
        send: value => push('app', value),
        onMessage(listener) {
            listeners.message.add(listener);
            return () => listeners.message.delete(listener);
        },
        onState(listener) {
            listeners.state.add(listener);
            return () => listeners.state.delete(listener);
        },
        close: () => close(),
    };
}
