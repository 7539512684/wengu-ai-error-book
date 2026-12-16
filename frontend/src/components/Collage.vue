<template>
  <!-- Original cut-paper artwork, shared by every question. A single SVG coordinate
       system keeps the hands, ladder, and loose tickets aligned on resize. -->
  <svg class="print-collage" viewBox="0 0 620 460" fill="none" aria-hidden="true">
    <defs>
      <!-- Keep the grain stationary and clip it to the printed silhouettes.
           Lighter stock on the book keeps the pages and pencil legible. -->
      <filter
        v-for="(strength, finish) in { 'ink-frost': 0.125, 'page-frost': 0.085 }"
        :key="finish"
        :id="finish"
        x="-2%"
        y="-2%"
        width="104%"
        height="104%"
        color-interpolation-filters="sRGB"
      >
        <feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="3" seed="18" result="dust" />
        <feColorMatrix
          in="dust"
          values="1.8 0 0 0 -.4  1.8 0 0 0 -.4  1.8 0 0 0 -.4  0 0 0 0 1"
          result="powder"
        />
        <feComposite in="powder" in2="SourceGraphic" operator="in" result="clipped" />
        <feComposite
          in="SourceGraphic"
          in2="clipped"
          operator="arithmetic"
          :k2="1 - strength"
          :k3="strength"
        />
      </filter>
      <radialGradient id="wg-fire" cx=".84" cy=".78" r=".96">
        <stop stop-color="#fff397" />
        <stop offset=".38" stop-color="#ffae24" />
        <stop offset=".7" stop-color="#f52681" />
        <stop offset="1" stop-color="#5427c7" />
      </radialGradient>
      <linearGradient id="wg-dawn" x1=".3" y1="0" x2=".63" y2="1">
        <stop stop-color="#ffd1a9" />
        <stop offset=".39" stop-color="#c7abff" />
        <stop offset=".78" stop-color="#356af1" />
        <stop offset="1" stop-color="#113799" />
      </linearGradient>
      <radialGradient id="wg-sea" cx=".77" cy=".66" r=".94">
        <stop stop-color="#72e8de" />
        <stop offset=".35" stop-color="#04b8b5" />
        <stop offset=".64" stop-color="#087594" />
        <stop offset="1" stop-color="#30378a" />
      </radialGradient>
      <linearGradient id="wg-dusk" x1=".1" y1="0" x2="1" y2=".98">
        <stop stop-color="#17246e" />
        <stop offset=".44" stop-color="#3c34bd" />
        <stop offset=".77" stop-color="#b226be" />
        <stop offset="1" stop-color="#ff5778" />
      </linearGradient>
      <radialGradient id="wg-candy" cx=".1" cy=".85" r="1.26">
        <stop stop-color="#fcd96f" />
        <stop offset=".3" stop-color="#fe534c" />
        <stop offset=".56" stop-color="#bd42d8" />
        <stop offset="1" stop-color="#2d2fe4" />
      </radialGradient>
      <linearGradient id="wg-ribbon">
        <stop stop-color="#ff912e" />
        <stop offset=".33" stop-color="#ffd05b" />
        <stop offset=".88" stop-color="#3856dc" />
        <stop offset="1" stop-color="#1923bb" />
      </linearGradient>
      <linearGradient id="wg-ticket" x1=".1" x2=".9" y1="0" y2="1">
        <stop stop-color="#127795" />
        <stop offset=".52" stop-color="#41dbcc" />
        <stop offset="1" stop-color="#bfffe8" />
      </linearGradient>
      <radialGradient id="wg-field" cx="50%" cy="65%" r="68%">
        <stop stop-color="#dafa21" />
        <stop offset=".65" stop-color="#46cb78" />
        <stop offset="1" stop-color="#0c8788" />
      </radialGradient>
      <radialGradient id="wg-ray">
        <stop stop-color="#fffdb7" />
        <stop offset=".11" stop-color="#f8ffaf" />
        <stop offset=".38" stop-color="#e6f794" stop-opacity=".49" />
        <stop offset="1" stop-color="#eeeb7b" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="wg-coat">
        <stop stop-color="#f73e50" />
        <stop offset=".55" stop-color="#bd362e" />
        <stop offset="1" stop-color="#442058" />
      </linearGradient>
      <linearGradient id="wg-sleeve" x1="1" x2=".1" y1=".3" y2=".6">
        <stop stop-color="#f4398e" />
        <stop offset=".64" stop-color="#c52271" />
        <stop offset="1" stop-color="#6c215b" />
      </linearGradient>
      <linearGradient id="wg-pants">
        <stop stop-color="#132143" />
        <stop offset=".56" stop-color="#29285e" />
        <stop offset="1" stop-color="#6247be" />
      </linearGradient>
      <radialGradient id="wg-shadow">
        <stop stop-color="#542655" stop-opacity=".5" />
        <stop offset="1" stop-color="#58336a" stop-opacity="0" />
      </radialGradient>
      <path id="wg-shine" d="M0 -24 Q0 -1 20 0 Q0 1 0 24 Q0 1 -20 0 Q0 -1 0 -24" fill="#fff" />
    </defs>
    <ellipse cx="316" cy="428" rx="282" ry="13" fill="url(#wg-shadow)" />
    <g class="paper-stack">
      <path fill="url(#wg-sea)" d="M136 81h125v153H136z" />
      <rect x="209" y="45" width="133" height="172" rx="12" fill="url(#wg-dusk)" />
      <path d="M331 72h129v160H331z" fill="url(#wg-fire)" />
      <path
        d="M460 72h78q6 0 2 9l-3 6q-3 5 1 10t0 10q-4 6 0 12t0 12t0 12t0 12t0 12t0 12t0 12t0 12v26h-78z"
        fill="url(#wg-dawn)"
      />
      <path d="M83 155h126v152H83z" fill="url(#wg-dawn)" />
      <path d="M83 155h126v55H83z" fill="url(#wg-candy)" />
      <path fill="url(#wg-dusk)" d="M436 194h171v131H436z" />
      <path d="M490 194h117v131H490z" fill="url(#wg-sea)" />
      <path d="M532 194q59 35 75 79v52h-29q-40-37-46-131" fill="url(#wg-dusk)" opacity=".38" />
      <path d="M72 305h135v97H72z" fill="url(#wg-candy)" />
      <path d="M172 315h129v93H172z" fill="url(#wg-dusk)" />
      <path fill="url(#wg-sea)" d="M306 314h169v96H306z" />
      <path fill="url(#wg-field)" d="M449 386v-56a40 40 0 1 1 80 0v56Z" />
      <g transform="translate(236 76)">
        <circle r="19" fill="url(#wg-ray)" />
        <circle r="3" fill="white" />
      </g>
      <g transform="translate(264 62)">
        <circle r="11" fill="url(#wg-ray)" />
        <circle r="2" fill="white" />
      </g>
      <g transform="translate(562 221)" fill="url(#wg-field)">
        <circle r="8" />
        <circle cx="13" cy="26" r="8" />
        <circle cx="19" cy="52" r="8" />
      </g>
      <use href="#wg-shine" transform="translate(175 120) scale(.83)" />
      <use href="#wg-shine" transform="translate(193 102) scale(.31)" />
      <use href="#wg-shine" transform="translate(494 121) scale(.7)" />
    </g>
    <g class="ticket-top">
      <path d="M154 1h57v16l-4 3 4 3v19h-57V23l4-3-4-3z" fill="url(#wg-ticket)" />
      <path d="M364 19h72v32q-4-4-8 0t-8 0t-8 0t-8 0t-8 0t-8 0t-8 0t-8 0t-8 0z" fill="#f85075" />
      <path stroke="#ffce69" stroke-width="4" d="M364 32h72" />
      <rect x="453" y="35" width="29" height="29" fill="url(#wg-sea)" />
      <circle cx="467" cy="49" r="6" fill="url(#wg-dusk)" />
    </g>
    <g class="ticket-side">
      <path d="M553 109h12v30h-12z M578 142h12v31h-12z" fill="url(#wg-ticket)" />
      <path d="M106 31h17v17h-17z M106 59h17v17h-17z" fill="url(#wg-dusk)" />
    </g>

    <!-- A student on a stepladder hanging a print -->
    <g>
      <path
        d="M5 429L56 246H74L103 428 M35 429L74 246M23 364H49M12 403h28M18 382h27M30 342h24M35 321h23M41 300h21M47 280h20M52 260h19"
        stroke="#211e31"
        stroke-width="2.6"
      />
      <path d="M50 246h28" stroke="#16162a" stroke-width="4" />
      <path d="M49 240q-1 5 3 5h12q1-3-8-5m10 0l1 5h15q1-3-10-5" fill="#151534" />
      <path d="M56 184l-8 56 10 2 8-40-1 39 11 1 1-56" fill="url(#wg-coat)" />
      <path d="M58 188l-2-26 11-12 7 5 2 34z" fill="url(#wg-coat)" />
      <path d="M59 151q-7-9-2-17 10-7 14 5l2 5-3 2-1 6-4-1-1 5z" fill="#9f4c3c" />
      <path d="M63 145l-2 7-7-1q-5-21 8-20 10-2 9 8l-6 1z" fill="#311e32" />
      <path d="M60 158q-7 1-3 10 8 8 21 2l15-20-6-4-14 12" fill="url(#wg-pants)" />
      <path d="M86 147l3-10 4 3 2-6-2 16z" fill="#bd6239" />
      <path d="M68 152l10-14 6 5-7 16" fill="#bf4638" />
      <g transform="translate(79 99) rotate(-12)">
        <path
          fill="url(#wg-ribbon)"
          d="M0 2Q0 0 4 0H58V8L55 12L58 16L55 20L58 24L55 28L58 32L55 36L58 40L55 44L58 48L55 52L58 56V62H0L3 57L0 52L3 47L0 42L3 37L0 32L3 27L0 22L3 17L0 12L3 7Z"
        />
      </g>
      <path d="M89 144l2-7 3-4 2 3-1 3-1 5-2 3" fill="#ad553c" />
    </g>
    <path d="M72 383h84v45H72z" fill="url(#wg-dusk)" />
    <path d="M105 383v10h10v11h10v11h10v13" stroke="#f32696" stroke-width="8" />
    <g class="ticket-front">
      <path d="M142 398h48v46h-48z" fill="url(#wg-fire)" />
      <path d="M363 404h70v23q-6 0-10-3t-10 0t-10 0t-10 0t-10 0t-10 0t-10 0z" fill="url(#wg-ribbon)" />
    </g>
    <!-- A second student supporting the outer panel -->
    <g>
      <path fill="url(#wg-candy)" d="M543 383h69v45h-69z" />
      <circle cx="577" cy="405" r="12" fill="url(#wg-fire)" />
      <circle cx="577" cy="405" r="7" fill="#492585" />
      <path d="M573 376q-12 4-11 7h14l1-7m3 0q-4 5-4 7h11l-2-8" fill="#1b1427" />
      <path d="M567 322l3 54h7l1-39 2 39h7l2-57z" fill="url(#wg-pants)" />
      <path d="M575 292q9-4 12 0l1 11 2 21-22 1 1-22-12-18 4-4 13 13" fill="url(#wg-sleeve)" />
      <path d="M577 290l1-4q-5-1-6-6l-1-7 10-2 4 10-2 10" fill="#b74e31" />
      <path d="M579 275q-7 1-9-3 4-7 11-4 9 2 5 12l-5 5" fill="#342035" />
      <circle cx="587" cy="269" r="5" fill="#402139" />
      <g transform="rotate(9 550 263)">
        <path d="M526 241h40v38h-40l3-4-3-4 3-4-3-4 3-4-3-4 3-4-3-4z" fill="url(#wg-fire)" />
        <use href="#wg-shine" transform="translate(546 260) scale(.49)" />
      </g>
      <path d="M560 282l-3-9-4 2 2 9" fill="#c6644a" />
      <path d="M581 293q9 3 4 10l-20 9-19-26 6-3 15 17" fill="url(#wg-sleeve)" />
      <path d="M546 286l-4-10 1-4 4 6 3-3 2 8" fill="#b2512e" />
    </g>
  </svg>
</template>
<style>
.wg .print-collage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  filter: url(#ink-frost);
}
.wg .print-collage .ticket-top {
  animation: cutout-float 6.4s ease-in-out -3s infinite alternate;
}
.wg .print-collage .ticket-side {
  animation: cutout-float 4s ease-in-out -1s infinite alternate-reverse;
}
.wg .print-collage .ticket-front {
  animation: cutout-float 5.2s ease-in-out infinite alternate;
}
.wg .is-paused .print-collage g {
  animation-play-state: paused;
}
@keyframes cutout-float {
  from {
    transform: translateY(-5px);
  }
  to {
    transform: translateY(5px);
  }
}
</style>
