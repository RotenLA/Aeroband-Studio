import { useId } from 'react';
import bassSwitchPhoto from '@/assets/home/bass-switch-reference.png';

/** The reference base never moves; only the lever changes its physical posture. */
export function MetalToggle({ on }: { on: boolean }) {
  const id = useId().replace(/:/g, '');
  return <span className="ct-metal-toggle" aria-hidden="true">
    <img className="ct-switch-base" src={bassSwitchPhoto} width={116} height={107} alt="" draggable={false}/>
    <svg className="ct-switch-lever" viewBox="0 0 100 100">
      <defs>
        <linearGradient id={`${id}-shaft`} x1="0" x2="1"><stop stopColor="#40382d"/><stop offset=".36" stopColor="#d8c5a6"/><stop offset=".6" stopColor="#8f7b5e"/><stop offset="1" stopColor="#362e24"/></linearGradient>
        <radialGradient id={`${id}-cap`} cx="35%" cy="25%" r="75%"><stop stopColor="#f0e0c5"/><stop offset=".3" stopColor="#b5a080"/><stop offset=".75" stopColor="#5e4e3b"/><stop offset="1" stopColor="#30281f"/></radialGradient>
      </defs>
      <ellipse cx="50" cy="53" rx="11" ry="8" fill="#201a13"/>
      {[false, true].map(state => <g key={String(state)} className={`ct-lever-pose ${state === on ? 'visible' : ''}`}>
        <path d={state ? 'M44 53 L42 24 Q50 18 58 24 L56 53 Q50 59 44 53' : 'M44 49 L42 75 Q50 81 58 75 L56 49 Q50 44 44 49'} fill={`url(#${id}-shaft)`} stroke="#493c2c" strokeWidth="1"/>
        <ellipse cx="50" cy={state ? 23 : 76} rx="9" ry="7" fill={`url(#${id}-cap)`} stroke="#544532" strokeWidth="1"/>
      </g>)}
    </svg>
  </span>;
}
