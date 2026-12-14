import upPhoto from '@/assets/home/toggle-up.webp';
import downPhoto from '@/assets/home/toggle-down.webp';
import leftPhoto from '@/assets/home/toggle-left.webp';
import rightPhoto from '@/assets/home/toggle-right.webp';
import lampOn from '@/assets/home/lamp-on.webp';
import lampOff from '@/assets/home/lamp-off.webp';

export const TOGGLE_PHOTOS = [upPhoto, downPhoto, leftPhoto, rightPhoto, lampOn, lampOff];
// Decode every pose up front so the first flip never waits on an image.
if (typeof window !== 'undefined') TOGGLE_PHOTOS.forEach(src => { const img = new Image(); img.src = src; });

/** Photographed lever poses lit from the same upper-left source; nothing is mirrored or rotated. */
export function MetalToggle({ on, horizontal = false }: { on: boolean; horizontal?: boolean }) {
  const [onSrc, offSrc] = horizontal ? [rightPhoto, leftPhoto] : [upPhoto, downPhoto];
  return <span className="ct-metal-toggle" aria-hidden="true">
    <img className={on ? 'visible' : ''} src={onSrc} width={212} height={212} alt="" draggable={false}/>
    <img className={on ? '' : 'visible'} src={offSrc} width={212} height={212} alt="" draggable={false}/>
  </span>;
}

/** Jewel pilot lamp: photographed lit and unlit states share one bezel. */
export function JewelLamp({ on }: { on: boolean }) {
  return <span className={on ? 'ct-led on' : 'ct-led'} aria-hidden="true">
    <img className={on ? '' : 'visible'} src={lampOff} width={140} height={140} alt="" draggable={false}/>
    <img className={on ? 'visible' : ''} src={lampOn} width={140} height={140} alt="" draggable={false}/>
  </span>;
}
