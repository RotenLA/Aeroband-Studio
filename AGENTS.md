# Architecture
- Keep preset JSON as slot/algo/parameter hex rows; create AG02 frames at runtime so transaction IDs and CRCs are never persisted.
- Route all Web Serial and JUCE serial traffic through the same browser protocol engine so native and web behavior stay identical.
- Use a JUCE GUI host with embedded SPA resources and native serial I/O, without audio drivers, because this app controls external DSP only.
- AG02 CRC-8 uses poly 0x07, init/xorout 0, no reflection; workbook example frames serve as regression vectors.

- Talk to the MCU over OP 0x03 for FX and gain; use OP 0x12 only for resource sessions. Tile 0 uses original 25-byte 0x22 (no inst_id), 0x23/0x24; Tile 1 uses 0x70/0x71/0x7C. Never send OP 0x04 because it is MCU→XMOS internal.
- Slot changes are sent as whole xmos_slot_data_t (u32 LE algo + 20 bytes) via SlotMirror, then one refresh per tile; disabled slots are written as algo 0.
- Tile 0 writes go through ResourceSessionTransport: START ACK precedes 0x22/0x24, USE scene with a nonzero session ID, serialized KEEPALIVE, and END1→END2 once writes go idle (~400ms) or on disconnect; reads (0x23) never START, because START makes the guitar screen show "loading" until END2. Manual mode alone does not grant write permission.
- Readback tolerates a bare 00 reply and keeps that tile's UI because unavailable firmware data must not erase the editor.

- Delivery zips exclude only top-level build/ and dist/; third_party SDK folders (e.g. WebView2 build/native) must ship intact and are verified file-by-file against the official packages.
