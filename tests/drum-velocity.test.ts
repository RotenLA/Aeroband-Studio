import {test,expect} from 'bun:test';
import {drumVelocity,scaledVelocity} from '../src/lib/drumEngine';
test('drum velocities scale 0.9 with only 5% contrast expansion about original 64',()=>{
 expect(drumVelocity(64)).toBe(58);expect(drumVelocity(100)).toBe(92);expect(drumVelocity(127)).toBe(117);expect(drumVelocity(1)).toBe(1);
 expect(drumVelocity(110)-drumVelocity(50)).toBeGreaterThan(Math.round(110*.9)-Math.round(50*.9));
 for(let v=1;v<127;v++){expect(drumVelocity(v)).toBeLessThanOrEqual(drumVelocity(v+1));expect(drumVelocity(v)).toBeGreaterThan(0);}
});
test('fixed Break and previous cymbal reduction remain intact',()=>{
 expect(scaledVelocity(36,90,true)).toBe(90);expect(scaledVelocity(46,70,true)).toBe(70);expect(scaledVelocity(44,50,true)).toBe(50);expect(scaledVelocity(42,100)).toBe(Math.round(drumVelocity(100)*.8));
});
