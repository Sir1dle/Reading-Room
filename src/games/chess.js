// The rules of chess. A position travels as FEN, the usual one-line notation. Square 0 is a8, square 63 is h1.
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const STRAIGHT = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const SLANTED = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const AROUND = [...STRAIGHT, ...SLANTED];
const JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const SLIDES = { r: STRAIGHT, b: SLANTED, q: AROUND };
// Rooks and kings that move, or rooks that are taken, end the right to castle.
const CORNERS = { 0: 'q', 7: 'k', 56: 'Q', 63: 'K', 4: 'kq', 60: 'KQ' };

const isWhite = piece => piece !== '' && piece === piece.toUpperCase();
const kindOf = piece => piece.toLowerCase();
const step = (from, down, right) => {
    const row = (from >> 3) + down;
    const column = (from & 7) + right;
    return row < 0 || row > 7 || column < 0 || column > 7 ? -1 : row * 8 + column;
};

export const nameOf = square => 'abcdefgh'[square & 7] + (8 - (square >> 3));
const squareOf = name => (/^[a-h][1-8]$/.test(name) ? 'abcdefgh'.indexOf(name[0]) + (8 - Number(name[1])) * 8 : -1);

// Returns null for anything that is not a playable position, because it can come from another player.
export function readFen(fen) {
    const parts = typeof fen === 'string' ? fen.split(' ') : [];
    if (parts.length !== 6) return null;
    const rows = parts[0].split('/').map(row => row.replace(/[1-8]/g, digit => '.'.repeat(Number(digit))));
    if (rows.length !== 8 || rows.some(row => !/^[prnbqkPRNBQK.]{8}$/.test(row))) return null;
    const board = [...rows.join('')].map(piece => (piece === '.' ? '' : piece));
    const one = piece => board.filter(item => item === piece).length === 1;
    if (!one('k') || !one('K') || !/^[wb]$/.test(parts[1]) || !/^(-|K?Q?k?q?)$/.test(parts[2])) return null;
    return { board, white: parts[1] === 'w', castle: parts[2].replace('-', ''), pass: squareOf(parts[3]), quiet: Number(parts[4]) || 0, turn: Number(parts[5]) || 1 };
}

export function writeFen({ board, white, castle, pass, quiet, turn }) {
    const rows = Array.from({ length: 8 }, (_, row) => board.slice(row * 8, row * 8 + 8).map(piece => piece || '.').join('').replace(/\.+/g, gap => gap.length));
    return [rows.join('/'), white ? 'w' : 'b', castle || '-', pass < 0 ? '-' : nameOf(pass), quiet, turn].join(' ');
}

function isAttacked(board, square, byWhite) {
    const holds = (at, kinds) => at >= 0 && board[at] && isWhite(board[at]) === byWhite && kinds.includes(kindOf(board[at]));
    if (JUMPS.some(([down, right]) => holds(step(square, down, right), 'n'))) return true;
    if (AROUND.some(([down, right]) => holds(step(square, down, right), 'k'))) return true;
    if ([-1, 1].some(right => holds(step(square, byWhite ? 1 : -1, right), 'p'))) return true;
    return [[STRAIGHT, 'rq'], [SLANTED, 'bq']].some(([ways, kinds]) => ways.some(([down, right]) => {
        let at = step(square, down, right);
        while (at >= 0 && !board[at]) at = step(at, down, right);
        return holds(at, kinds);
    }));
}

export const isCheck = ({ board, white }) => isAttacked(board, board.indexOf(white ? 'K' : 'k'), !white);

function reach({ board, white, castle, pass }) {
    const found = [];
    board.forEach((piece, from) => {
        if (!piece || isWhite(piece) !== white) return;
        const kind = kindOf(piece);
        const isFree = at => at >= 0 && !board[at];
        const isPrey = at => at >= 0 && board[at] && isWhite(board[at]) !== white;
        const add = to => found.push({ from, to });
        if (kind === 'p') {
            const ahead = white ? -1 : 1;
            const last = white ? 0 : 7;
            const push = to => (to >> 3 === last ? [...'qrbn'].forEach(promote => found.push({ from, to, promote })) : add(to));
            const next = step(from, ahead, 0);
            if (isFree(next)) {
                push(next);
                const far = step(next, ahead, 0);
                if (from >> 3 === (white ? 6 : 1) && isFree(far)) add(far);
            }
            [-1, 1].map(right => step(from, ahead, right)).filter(to => isPrey(to) || (to >= 0 && to === pass)).forEach(push);
        } else if (SLIDES[kind]) {
            for (const [down, right] of SLIDES[kind]) {
                let to = step(from, down, right);
                for (; isFree(to); to = step(to, down, right)) add(to);
                if (isPrey(to)) add(to);
            }
        } else {
            (kind === 'n' ? JUMPS : AROUND).map(([down, right]) => step(from, down, right)).filter(to => isFree(to) || isPrey(to)).forEach(add);
        }
    });

    const home = white ? 60 : 4;
    const [short, long] = white ? 'KQ' : 'kq';
    const rook = white ? 'R' : 'r';
    const isSafe = (...squares) => squares.every(square => !isAttacked(board, square, !white));
    if (board[home] !== (white ? 'K' : 'k')) return found;
    if (castle.includes(short) && board[home + 3] === rook && !board[home + 1] && !board[home + 2] && isSafe(home, home + 1)) found.push({ from: home, to: home + 2 });
    if (castle.includes(long) && board[home - 4] === rook && !board[home - 1] && !board[home - 2] && !board[home - 3] && isSafe(home, home - 1)) found.push({ from: home, to: home - 2 });
    return found;
}

export function play(position, { from, to, promote = 'q' }) {
    const { white, pass } = position;
    const board = [...position.board];
    const piece = board[from];
    const isPawn = kindOf(piece) === 'p';
    const takes = Boolean(board[to]) || (isPawn && to === pass);
    board[to] = isPawn && (to >> 3 === 0 || to >> 3 === 7) ? (white ? promote.toUpperCase() : promote) : piece;
    board[from] = '';
    if (isPawn && to === pass) board[to + (white ? 8 : -8)] = '';
    if (kindOf(piece) === 'k' && Math.abs(to - from) === 2) {
        const [rookFrom, rookTo] = to > from ? [from + 3, from + 1] : [from - 4, from - 1];
        board[rookTo] = board[rookFrom];
        board[rookFrom] = '';
    }
    const lost = (CORNERS[from] ?? '') + (CORNERS[to] ?? '');
    const enemyPawn = white ? 'p' : 'P';
    // Only noted when a pawn stands ready to take, so equal positions also read the same.
    const isPassed = isPawn && Math.abs(to - from) === 16 && [-1, 1].some(right => board[step(to, 0, right)] === enemyPawn);
    return {
        board, white: !white, castle: [...position.castle].filter(side => !lost.includes(side)).join(''),
        pass: isPassed ? (from + to) / 2 : -1, quiet: isPawn || takes ? 0 : position.quiet + 1, turn: position.turn + (white ? 0 : 1),
    };
}

export const legalMoves = position => reach(position).filter(move => {
    const { board } = play(position, move);
    return !isAttacked(board, board.indexOf(position.white ? 'K' : 'k'), !position.white);
});

// What counts as the same position when it comes up again.
export const keyOf = position => writeFen(position).split(' ').slice(0, 4).join(' ');

function cannotWin(board) {
    const pieces = board.map((piece, square) => ({ kind: kindOf(piece), shade: ((square >> 3) + square) % 2 })).filter(({ kind }) => kind && kind !== 'k');
    if (pieces.length < 2) return pieces.every(({ kind }) => 'bn'.includes(kind));
    return pieces.every(({ kind, shade }) => kind === 'b' && shade === pieces[0].shade);
}

// How the game ended, or "". "seen" are the keys of all positions so far, with this one.
export function endOf(position, seen = []) {
    if (!legalMoves(position).length) return isCheck(position) ? 'mate' : 'stalemate';
    if (cannotWin(position.board)) return 'material';
    if (position.quiet >= 100) return 'quiet';
    const key = keyOf(position);
    return seen.filter(item => item === key).length >= 3 ? 'repeat' : '';
}

// The move as chess players write it, such as Nf3 or exd8=Q+.
export function describeMove(position, move) {
    const { board, pass } = position;
    const { from, to, promote } = move;
    const kind = kindOf(board[from]);
    const after = play(position, move);
    const sign = isCheck(after) ? (legalMoves(after).length ? '+' : '#') : '';
    if (kind === 'k' && Math.abs(to - from) === 2) return (to > from ? 'O-O' : 'O-O-O') + sign;
    const takes = board[to] || (kind === 'p' && to === pass) ? 'x' : '';
    if (kind === 'p') return (takes ? nameOf(from)[0] : '') + takes + nameOf(to) + (promote ? `=${promote.toUpperCase()}` : '') + sign;
    const twins = legalMoves(position).filter(other => other.to === to && other.from !== from && board[other.from] === board[from]).map(other => nameOf(other.from));
    const [column, row] = nameOf(from);
    const which = !twins.length ? '' : twins.every(twin => twin[0] !== column) ? column : twins.every(twin => twin[1] !== row) ? row : column + row;
    return kind.toUpperCase() + which + takes + nameOf(to) + sign;
}
