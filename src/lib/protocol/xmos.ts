export const GAIN_IDS: Record<string, number> = {gain_in_1:1,gain_in_2:2,gain_in_3:3,gain_in_4:4,gain_out_1:5,gain_out_2:6,gain_out_3:7,gain_out_4:8,gain_out_total:9,gain_usb_in:11,gain_link_out_1:12,gain_link_out_2:13};
export const MUTE_IDS: Record<string, number> = {mute_1:14,mute_2:15,mute_3:16,mute_4:17};
export type Command = {cmd: number; payload: Uint8Array; read?: boolean};
// Legacy textual descriptors are internal only; never sent as ASCII.
export function commandFromText(text: string): Command {
  const [name,...args] = text.trim().split(/\s+/);
  let cmd: number; let values: number[];
  if (name === 'cmd_xmos_set_gain_ctrl' || name === 'cmd_xmos_set_mute_ctrl') {
    const ids = name === 'cmd_xmos_set_gain_ctrl' ? GAIN_IDS : MUTE_IDS;
    const id = ids[args[0] ?? '']; if (id === undefined) throw new Error('未知Gain/Mute ID');
    cmd = name === 'cmd_xmos_set_gain_ctrl' ? 9 : 11; values = [id,Number(args[1])];
    if (values[1] === undefined || values[1] > (cmd === 9 ? 127 : 1)) throw new Error('Gain/Mute范围错误');
  } else {
    values = args.map(Number);
    switch (name) {
      case 'cmd_xmos_set_algo_params': cmd=1; break;
      case 'cmd_xmos_set_slot_clean': cmd=3; values.push(1); break;
      case 'cmd_xmos_set_slot_enable': cmd=5; break;
      case 'cmd_xmos_set_slot_algo_select': cmd=7; break;
      default: throw new Error('不支持的指令: ' + name);
    }
    if (values[0] !== 0 && values[0] !== 1) throw new Error('Tile非法');
    if (cmd === 7 && values.length !== 6) throw new Error('映射必须是5字节');
    if (cmd !== 7 && (values[1] === undefined || values[1] >= (values[0] === 0 ? 5 : 3))) throw new Error('槽位非法');
    if (cmd === 1 && (!values[2] || values[2] > 28)) throw new Error('算法ID非法');
  }
  if (values.some(v => !Number.isInteger(v) || v < 0 || v > 255)) throw new Error('参数必须为uint8');
  return {cmd,payload:new Uint8Array(values)};
}
export type DeviceSnapshot = { tiles: {tile:0|1; algos:number[]; slots:{slot:number;algo:number;values:number[];enabled:boolean}[]}[]; gains:Record<string,number>; mutes:Record<string,boolean> };
