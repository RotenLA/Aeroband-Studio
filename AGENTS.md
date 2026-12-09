# Architecture
- Keep preset JSON as slot/algo/parameter hex rows; create AG02 frames at runtime so transaction IDs and CRCs are never persisted.
- Route all Web Serial and JUCE serial traffic through the same browser protocol engine so native and web behavior stay identical.
- Use a JUCE GUI host with embedded SPA resources and native serial I/O, without audio drivers, because this app controls external DSP only.
- AG02 CRC-8 uses poly 0x07, init/xorout 0, no reflection; workbook example frames serve as regression vectors.

- Talk only to the MCU over OP 0x03 (Tile 0: 0x22/0x23/0x24, Tile 1: 0x70/0x71/0x7C, gain 0x78/0x79); OP 0x04 is MCU→XMOS internal.
- Slot changes are sent as whole xmos_slot_data_t (u32 LE algo + 20 bytes) via SlotMirror, then one refresh per tile; disabled slots are written as algo 0.
- FX slot writes need the guitar in manual mode (0x9C music_mode=0); readback tolerates a bare 00 reply and keeps that tile's UI, because firmware rejects FX writes with ACK 09 outside manual mode.
