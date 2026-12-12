import { test, expect } from 'bun:test';
import { VINYL_STYLES, DISCS_PER_STYLE, initialVinylState, vinylReducer, discPosition } from '../src/lib/vinyl';
test('test catalogue has five styles and ten discs per style',()=>{expect(VINYL_STYLES).toHaveLength(5);expect(DISCS_PER_STYLE).toBe(10);});
test('startup selects first disc of first style',()=>{expect(initialVinylState.style).toBe(0);expect(initialVinylState.selected).toBe(0);});
test('five discs visible, scroll reveals remaining discs within bounds',()=>{let s=initialVinylState;for(let i=0;i<20;i++)s=vinylReducer(s,{type:'scroll',direction:1});expect(s.offset).toBe(5);expect(Array.from({length:10},(_,i)=>discPosition(i,s.offset).visible).filter(Boolean)).toHaveLength(5);expect(discPosition(9,s.offset).visible).toBe(true);});
test('style resets to first disc and preserves expanded state',()=>{const s=vinylReducer({...initialVinylState,selected:8,expanded:true,playing:3},{type:'style',style:4});expect(s.selected).toBe(0);expect(s.style).toBe(4);expect(s.expanded).toBe(true);expect(s.playing).toBe(null);});
test('disc selection retracts and loads selected disc',()=>{const s=vinylReducer({...initialVinylState,expanded:true},{type:'select',disc:7});expect(s.selected).toBe(7);expect(s.expanded).toBe(false);});
test('all playback sites share one exclusive playing disc',()=>{let s=vinylReducer(initialVinylState,{type:'play',disc:1});s=vinylReducer(s,{type:'play',disc:4});expect(s.playing).toBe(4);s=vinylReducer(s,{type:'play',disc:4});expect(s.playing).toBe(null);});
test('choose discs toggles expanded state',()=>{const s=vinylReducer(initialVinylState,{type:'expand'});expect(s.expanded).toBe(true);expect(vinylReducer(s,{type:'expand'}).expanded).toBe(false);});
