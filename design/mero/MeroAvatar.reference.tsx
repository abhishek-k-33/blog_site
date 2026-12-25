/**
 * Mero's head for the logo chip (DESIGN.md §5.1, §7.2: 36–38px circle).
 * Eyes are closed while the hero cat sleeps and open once she wakes:
 * driven by `html[data-mero]` (set by HeroMotion), CSS in app/styles/header.css.
 * Decorative: the logo link's aria-label carries the meaning.
 */
export function MeroAvatar() {
  return (
    <svg viewBox="0 0 38 38" className="mero-avatar" aria-hidden="true" focusable="false">
      <circle cx="19" cy="19" r="19" fill="#151E38" />
      {/* head + ears */}
      <path
        d="M7.5 37 C6 30 6.5 24 9 20.5 L8.2 10.5 L14.2 15.4 C17.2 14.4 20.8 14.4 23.8 15.4 L29.8 10.5 L29 20.5 C31.5 24 32 30 30.5 37 Z"
        fill="#3A3A3A"
        stroke="#1E1813"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* fur tufts at the ears */}
      <path d="M10 13.6l1.6 2M28 13.6l-1.6 2" stroke="#5A5A5E" strokeWidth="1" strokeLinecap="round" />
      {/* rim light, lamp side */}
      <path d="M29.6 12.5 L29 20.5 C31 23.5 31.6 27 31.2 31" fill="none" stroke="#F6C566" strokeOpacity=".6" strokeWidth="1" strokeLinecap="round" />
      {/* open eyes */}
      <g className="mero-avatar__open">
        <ellipse cx="14.6" cy="24.6" rx="3.1" ry="3.4" fill="#F2C15A" stroke="#1E1813" strokeWidth="1" />
        <ellipse cx="23.4" cy="24.6" rx="3.1" ry="3.4" fill="#F2C15A" stroke="#1E1813" strokeWidth="1" />
        <ellipse cx="14.8" cy="24.8" rx="1" ry="2.5" fill="#1E1813" />
        <ellipse cx="23.6" cy="24.8" rx="1" ry="2.5" fill="#1E1813" />
        <circle cx="15.8" cy="23.4" r=".7" fill="#F7F1E3" />
        <circle cx="24.6" cy="23.4" r=".7" fill="#F7F1E3" />
      </g>
      {/* closed eyes */}
      <g className="mero-avatar__closed" fill="none" stroke="#C9803A" strokeWidth="1.4" strokeLinecap="round">
        <path d="M11.8 25.2c1.6 1.6 3.8 1.6 5.4 0" />
        <path d="M20.8 25.2c1.6 1.6 3.8 1.6 5.4 0" />
      </g>
      {/* nose */}
      <path d="M18.2 28.6h1.6l-.8.9z" fill="#1E1813" />
    </svg>
  );
}
