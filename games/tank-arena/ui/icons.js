const paths = {
  game:'<path d="M7 5h10c2.3 0 3.2 1.8 3.7 4l1.2 7c.5 3-2.5 4.5-4.3 2.6L15 16H9l-2.6 2.6c-1.8 1.9-4.8.4-4.3-2.6l1.2-7C3.8 6.8 4.7 5 7 5Z"/><path d="M6.5 10.5h5M9 8v5m6.5-1.4h.1m2.1-2.2h.1"/>',
  code:'<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
  cup:'<path d="M6 3h12v5a6 6 0 0 1-12 0Zm0 2H2v2c0 3 2 5 5 5m11-7h4v2c0 3-2 5-5 5m-5 2v4m-5 3h10m-8 0v-2h6v2"/>',
  sound:'<path d="M11 4 6 9H3v6h3l5 5zM15 8c2.4 2.2 2.4 5.8 0 8m3-11c4.4 4 4.4 10 0 14"/>',
  mute:'<path d="M11 4 6 9H3v6h3l5 5zM16 9l6 6m0-6-6 6"/>',
  help:'<circle cx="12" cy="12" r="9.6"/><path d="M9.3 9a2.8 2.8 0 1 1 4.6 2.1c-1 .8-1.9 1-1.9 2.5m0 3.3h.01"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  cpu:'<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 7V3H9M4 12H2v3h2m16-3h2v3h-2m-11-3v2m6-2v2"/>',
  users:'<circle cx="9" cy="8" r="4"/><path d="M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M16 4.5a3.7 3.7 0 0 1 0 7.1m2 3c2.5.7 4 2 4 5.4"/>',
  lan:'<rect x="8" y="2" width="8" height="6" rx="1"/><rect x="2" y="16" width="7" height="5" rx="1"/><rect x="15" y="16" width="7" height="5" rx="1"/><path d="M12 8v4m-6.5 4v-4h13v4"/>',
  play:'<path fill="currentColor" d="M6 4v16l13-8z"/>',
  pause:'<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  stop:'<path d="M5 5h14v14H5z" fill="currentColor"/>',
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  retry:'<path d="M3 10a9 9 0 1 1 1.6 7M3 4v6h6"/>',
  shuffle:'<path d="M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2.3 0 3.6-1.7 5-3.6M14 9c1.2-1.8 2.4-3 4-3h3m-3-3 3 3-3 3"/>',
  map:'<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2zm6-2v15m8-12v15"/>',
  expand:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  collapse:'<path d="M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  upload:'<path d="M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5"/>',
  download:'<path d="M12 3v13m-5-5 5 5 5-5M3 15v5h18v-5"/>',
  book:'<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
  key:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="1"/><path d="M15 5V3H3v12h2"/>',
  fire:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  up:'<path d="M12 20V4m-7 7 7-7 7 7"/>',
  down:'<path d="M12 4v16m-7-7 7 7 7-7"/>',
  left:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  right:'<path d="M4 12h16m-7-7 7 7-7 7"/>'
};
export function icon(name) {
  return `<svg class="ico" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">`+(paths[name] || '')+'</svg>';
}
export function tankIcon() {
  return `<svg aria-hidden="true" class="mini" viewBox="0 0 54 36" width="54" height="36">
    <g stroke="var(--ink)" stroke-width="2.6" stroke-linejoin="round">
      <path fill="currentColor" d="M13 18l3-12h16l5 12z"/>
      <path fill="currentColor" d="M32 8h19v5H34z"/>
      <path fill="currentColor" d="M5 16h34l6 8H2z"/>
      <rect fill="var(--ink)" x="3" y="22" width="41" height="11" rx="5"/>
    </g>
    <path fill="var(--ink)" d="M19 2h10v5H19z"/>
    <g fill="var(--paper)"><path d="M19 8h6v2h-6z"/><circle cx="10" cy="27.5" r="2.8"/><circle cx="19" cy="27.5" r="2.8"/><circle cx="28" cy="27.5" r="2.8"/><circle cx="37" cy="27.5" r="2.8"/></g>
  </svg>`;
}
export function fillIcons(root=document) {
  for (const el of root.querySelectorAll('[data-i]')) {
    el.innerHTML = el.dataset.i === 'tank' ? tankIcon() : icon(el.dataset.i);
  }
}
