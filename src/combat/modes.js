// The kinds of fight the host can choose from.
import * as classicScan from './classic/scan.js';
import { openClassic } from './classic/ui.js';
import * as soulScan from './scan.js';
import { openCombat } from './ui.js';

const SOUL_ART = `<svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<rect width="320" height="170" fill="#05000a"/><path d="M0 20H320M0 50H320M0 80H320M0 110H320M20 0V130M60 0V130M100 0V130M140 0V130M180 0V130M220 0V130M260 0V130M300 0V130" stroke="#3b0a5c"/>
<path d="M24 34h30v30H24zM24 78h30v30H24z" fill="#1b1026" stroke="#a77bff" stroke-width="3"/><path d="M258 44h40v48h-40z" fill="#26101a" stroke="#e2385a" stroke-width="3"/>
<path d="M112 22h96v96h-96z" fill="#000" stroke="#18c038" stroke-width="5"/><path d="M152 78h6v4h4v-4h6v4h4v8h-4v4h-4v4h-8v-4h-4v-4h-4v-8h4z" fill="#ff2038"/>
<path d="M126 34h6v14h-6zM146 44h6v14h-6zM174 36h6v14h-6zM190 58h6v14h-6zM128 74h6v14h-6z" fill="#fff"/>
<path d="M0 130H320V170H0z" fill="#000"/><path d="M0 130H320" stroke="#4b2a63" stroke-width="3"/><path d="M22 142h44v16H22zM80 142h44v16H80zM138 142h44v16h-44zM196 142h44v16h-44zM254 142h44v16h-44z" fill="none" stroke="#ff9a2e" stroke-width="3"/>
</svg>`;

const CLASSIC_ART = `<svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><radialGradient id="rf_glow" cy=".3"><stop stop-color="#5a1826"/><stop offset="1" stop-color="#0c0508"/></radialGradient></defs><rect width="320" height="170" fill="url(#rf_glow)"/>
<path d="M124 82q4-20 26-24l4-8h12l4 8q22 4 26 24z" fill="#4d1824"/><path d="M146 40q0 16 14 18 14-2 14-18v-8h-28z" fill="#33131c"/><path d="M143 32l-3-16 10 8 10-12 10 12 10-8-3 16z" fill="#e2385a"/><path d="M151 40l6 2-6 1zM169 40l-6 2 6 1z" fill="#fff"/>
<rect x="112" y="87" width="96" height="6" rx="3" fill="#000"/><rect x="112" y="87" width="66" height="6" rx="3" fill="#e2385a"/>
<g fill="#17131d" stroke-width="2"><circle cx="100" cy="112" r="11" stroke="#a98bff"/><circle cx="140" cy="112" r="11" stroke="#f2a7d8"/><circle cx="180" cy="112" r="11" stroke="#7fb0ff"/><circle cx="220" cy="112" r="11" stroke="#a8ecff"/></g>
<g fill="#1c0f14" stroke="#a8465a"><rect x="24" y="134" width="62" height="26" rx="3"/><rect x="94" y="134" width="62" height="26" rx="3" stroke="#f3b9c4" fill="#5a1f2d"/><rect x="164" y="134" width="62" height="26" rx="3"/><rect x="234" y="134" width="62" height="26" rx="3"/></g>
</svg>`;

export const MODES = [
    {
        id: 'deltarune',
        name: 'Deltarune style',
        about: 'Time your hits, then steer the heart to dodge. Enemies can be talked down and spared.',
        suits: 'Bosses, rivals, and foes who might change their mind.',
        art: SOUL_ART,
        scan: soulScan,
        open: openCombat,
    },
    {
        id: 'classic',
        name: 'Turn-based',
        about: 'See what each enemy plans, choose your move, and watch the round play out. No quick reactions needed.',
        suits: 'Armies, tactical battles, and players who want time to think.',
        art: CLASSIC_ART,
        scan: classicScan,
        open: openClassic,
    },
];
