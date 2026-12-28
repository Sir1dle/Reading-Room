// A small MQTT client. Public brokers introduce the players to each other and carry messages when no direct connection is possible.
// They only ever see encrypted bytes.
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const PING_MS = 30000;
const OPEN_MS = 10000;
const MAX_WAIT_MS = 15000;
const MAX_PACKET = 1 << 20;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function text(value) {
    const bytes = encoder.encode(value);
    return [bytes.length >> 8, bytes.length & 255, ...bytes];
}

function packet(type, head, body = new Uint8Array()) {
    const size = [];
    let left = head.length + body.length;
    do {
        const byte = left % 128;
        left = Math.floor(left / 128);
        size.push(left ? byte | 128 : byte);
    } while (left);
    const bytes = new Uint8Array(1 + size.length + head.length + body.length);
    bytes.set([type, ...size, ...head]);
    bytes.set(body, 1 + size.length + head.length);
    return bytes;
}

// Takes whole packets off the front of the received bytes and returns what is left over.
function readPackets(bytes, onPacket) {
    let start = 0;
    while (start < bytes.length) {
        let size = 0;
        let at = start + 1;
        let scale = 1;
        let more = true;
        while (more) {
            if (at >= bytes.length) return bytes.slice(start);
            size += (bytes[at] & 127) * scale;
            scale *= 128;
            more = bytes[at] > 127;
            at += 1;
        }
        if (size > MAX_PACKET) throw new Error('Packet too large');
        if (at + size > bytes.length) return bytes.slice(start);
        onPacket(bytes[start], bytes.subarray(at, at + size));
        start = at + size;
    }
    return new Uint8Array();
}

function connectBroker(url, topic, onMessage, onState) {
    let socket = null;
    let open = false;
    let closed = false;
    let failures = 0;
    let retry = 0;
    let ping = 0;

    function setOpen(value) {
        if (open === value) return;
        open = value;
        onState();
    }

    function connect() {
        const ws = new WebSocket(url, 'mqtt');
        ws.binaryType = 'arraybuffer';
        socket = ws;
        let rest = new Uint8Array();
        let ended = false;

        // A dead connection can take minutes to report that it closed, so this does not wait for the event.
        const end = () => {
            if (ended) return;
            ended = true;
            clearTimeout(slow);
            clearInterval(ping);
            ws.close();
            setOpen(false);
            if (closed) return;
            failures += 1;
            retry = setTimeout(connect, Math.min(MAX_WAIT_MS, 1000 * 2 ** (failures - 1)));
        };
        const slow = setTimeout(end, OPEN_MS);

        const onPacket = (type, body) => {
            const kind = type >> 4;
            if (kind === 2) {
                if (body[1] !== 0) return end();
                ws.send(packet(0x82, [0, 1, ...text(topic), 0]));
            } else if (kind === 9) {
                if (body[2] > 2) return end();
                clearTimeout(slow);
                failures = 0;
                let answered = true;
                ws.addEventListener('message', () => { answered = true; });
                ping = setInterval(() => {
                    if (!answered) return end();
                    answered = false;
                    ws.send(packet(0xc0, []));
                }, PING_MS);
                setOpen(true);
            } else if (kind === 3) {
                const length = (body[0] << 8) | body[1];
                if (decoder.decode(body.subarray(2, 2 + length)) === topic) onMessage(body.slice(2 + length));
            }
        };

        ws.addEventListener('open', () => {
            const id = `rr${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
            ws.send(packet(0x10, [...text('MQTT'), 4, 2, 0, 60, ...text(id)]));
        });
        ws.addEventListener('message', event => {
            if (ended) return;
            const added = new Uint8Array(event.data);
            const all = new Uint8Array(rest.length + added.length);
            all.set(rest);
            all.set(added, rest.length);
            try {
                rest = readPackets(all, onPacket);
            } catch {
                end();
            }
        });
        ws.addEventListener('error', end);
        ws.addEventListener('close', end);
    }
    connect();

    return {
        isOpen: () => open,
        publish(to, bytes) {
            if (open && socket.readyState === WebSocket.OPEN) socket.send(packet(0x30, text(to), bytes));
        },
        close() {
            closed = true;
            clearTimeout(retry);
            clearInterval(ping);
            socket?.close();
        },
    };
}

// Listens on "topic" through every broker at once. The same message can arrive more than once.
export function createRelay(topic, { onMessage, onState = () => {} }) {
    const brokers = [];
    const isOpen = () => brokers.some(broker => broker.isOpen());
    BROKERS.forEach(url => brokers.push(connectBroker(url, topic, onMessage, () => onState(isOpen()))));
    return {
        isOpen,
        publish: (to, bytes) => brokers.forEach(broker => broker.publish(to, bytes)),
        close: () => brokers.forEach(broker => broker.close()),
    };
}
