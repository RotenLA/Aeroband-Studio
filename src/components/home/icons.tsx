import type { SVGProps } from 'react';

// Five-pin DIN (MIDI) connector drawn in code: no extra font or image to load, and it inherits the button's colour.
export function MidiDin({ size = 15, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M9.5 19.7h5" />
      <g fill="currentColor" stroke="none">
        <circle cx="8.2" cy="9.7" r="1.25" />
        <circle cx="12" cy="8.1" r="1.25" />
        <circle cx="15.8" cy="9.7" r="1.25" />
        <circle cx="9.6" cy="13.9" r="1.25" />
        <circle cx="14.4" cy="13.9" r="1.25" />
      </g>
    </svg>
  );
}
