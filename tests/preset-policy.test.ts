import { describe, expect, test } from 'bun:test';
import { presetEnables, presetToneCommand } from '@/lib/presetPolicy';
import { buildHexCommands, parseHexCommands, rebuildPresetFromHex, type Tile1Preset } from '@/components/PresetBar';
import { buildTileScript } from '@/lib/protocol/refresh';

describe('tone versus effects presets', () => {
  test('tone preset selects Timbre while FX-only never changes it', () => {
    expect(presetToneCommand('tone', 'GE000')).toBe('cmd_set_tone GE000');
    expect(presetToneCommand('fx', 'GE000')).toBeNull();
    expect(presetToneCommand('tone', 'unknown')).toBeNull();
  });
  test('an empty middle slot stays empty beside an occupied bypassed slot', () => {
    expect(presetEnables([3, 0, 4], {2:true})).toEqual([true,false,false,false,false]);
    expect(presetEnables([3, 0, 4], {})).toEqual([true,false,true,false,false]);
  });
  test('scaled Gain survives export/import without double scaling', () => {
    const commands = buildTileScript({tile:0,slotCount:5,algoIds:[1],enables:[true,false,false,false,false],params:[{slot:0,algoId:1,values:[0,128,128,128,128,128,128,128]}]});
    const preset: Tile1Preset = {name:'roundtrip',savedAt:1,tile1Order:[1],paramValues:{},commands};
    const rows = buildHexCommands(preset,'tile1');
    const parsed = parseHexCommands(rows,'tile1');
    expect(parsed.paramsPerSlot[0]?.[1]).toBe(128);
    const again = buildHexCommands({...preset,commands:buildTileScript({tile:0,slotCount:5,algoIds:parsed.algoPerSlot,enables:[true,false,false,false,false],params:[{slot:0,algoId:1,values:parsed.paramsPerSlot[0] ?? []}]})},'tile1');
    expect(again).toEqual(rows);
  });
  test('built-in FX rows preserve values after reconstruction', () => {
    const rows=['00 0A 00 B5 1A 00','01 14 AA 20 80 00 FF 0C 00 60 80','02 03 80 5E FF FF','03 00','04 00'];
    const parsed=parseHexCommands(rows,'tile1');
    const commands=buildTileScript({tile:0,slotCount:5,algoIds:parsed.algoPerSlot,enables:parsed.algoPerSlot.map(Boolean),params:parsed.algoPerSlot.flatMap((algoId,slot)=>algoId?[{slot,algoId,values:parsed.paramsPerSlot[slot] ?? []}]:[])});
    const preset=rebuildPresetFromHex('轻过载1','tile1',parsed.algoPerSlot,parsed.paramsPerSlot,commands);
    expect(buildHexCommands(preset,'tile1')).toEqual(rows);
  });
});