# Architecture
- StudioEditor owns the pinned five-slot presentation and model-specific editor; retain the existing index state callbacks and protocol engine so UI redesigns do not alter serial transactions.
- Keep preset JSON as slot/algo/parameter hex rows; create AG02 frames at runtime so transaction IDs and CRCs are never persisted.
- Route all Web Serial and JUCE serial traffic through the same browser protocol engine so native and web behavior stay identical.
- Use a JUCE GUI host with embedded SPA resources and native serial I/O, no audio devices (audio_devices: MIDI IN/OUT only).
- AG02 CRC-8 uses poly 0x07, init/xorout 0, no reflection; workbook example frames serve as regression vectors.

- Chain ends (timbre, STORE) are matching buttons opening anchored tile-grid cards, centred on the chain line, because nested dropdowns inside cards got clipped. The chain input and complete tone presets send the chosen timbre as SET TONE 0x20; FX-only presets never send SET TONE; the toolbar groups chain categories as Stomps/AMPs/Cabinets/Others in src/config/pickerGroups.ts without touching firmware IDs.
- Talk to the MCU over OP 0x03 for FX and gain; use OP 0x12 only for resource sessions. Tile 0 uses 22-byte 0x22 (slot + u8 algo + 20B, per firmware log), 0x23/0x24; tone presets send validated Timbre before FX; Tile 1 uses 0x70/0x71/0x7C. Never send OP 0x04 because it is MCU→XMOS internal.
- Tile 0 edits capture five slots via SlotMirror and LatestSnapshotQueue, awaiting one resource transaction; coalesce unsent snapshots to avoid partial chains. Disabled slots use algo 0.
- Tile 0 writes go through ResourceSessionTransport: each batch is one USE-scene transaction START → 0x22… → END1 → END2 with one nonzero session ID, then the ID rotates; no KEEPALIVE/RESTORE. Per the firmware sequence doc, END2 commits the edit to the running state and releases the loading screen. Reads (0x23) never START.
- Tile 0 sends only 0x22 (firmware guard auto-refreshes) and preset loads carry no gain 0x78 wrap, because extra codes disturbed the firmware sequence.
- Readback tolerates a bare 00 reply and keeps that tile's UI because unavailable firmware data must not erase the editor.

- Delivery zips exclude only top-level build/ and dist/; third_party SDK folders (e.g. WebView2 build/native) must ship intact and are verified file-by-file against the official packages.
- Each Tile 1 model has one spec in src/config/deviceSkins.ts rendered by hardware/DeviceFace; the slot miniature is the same DOM scaled down, so chain and editor can never drift apart.
- Hardware textures are local bundled files preloaded at start-up (no CDN pointers) so the offline JUCE build and model switching never wait on the network.
- UI↔firmware value scaling lives only in cmdSetAlgoParams (toWireValues) and device readback (fromWireValues), so presets and UI state always hold 0..255 UI values.
- Two switches only: the chain slot switch changes physical-slot bypass; a device's own footswitch/power switch exists only when its algo has an ON/OFF byte and changes that byte. Both commit Tile 0; devices without an ON/OFF byte follow the slot, with no fake footswitch.
- Knobs are drawn procedurally (CSS, opaque, one centre) instead of a bitmap so the cap can never wobble or show the panel colour.
- Parameter labels go through prettyName (camelCase split) and wrap within the knob width; 2-picker pedals put the pickers left/right of the logo, so pedal faces never overflow.
- Serial connect reuses the last chosen port (Web: matching getPorts() VID/PID; JUCE: saved path) and only shows the picker when it is missing; baud is fixed because USB CDC ignores it.
- Port picker and serial log are anchored floating cards without a backdrop so editing stays usable while they are open.
- The device's own switch shows and toggles its own byte (switchOn) independent of the slot switch; the face only dims when not live.
- Preset files hold real firmware bytes; import converts them to UI values once in parseHexCommands, and fromWireValues treats bytes above the real max as legacy 0..255 values, so old files never pin at 255.
- STORE to guitar is one IMPORT-scene (2) session START → SET TONE 0x20 → five 0x22 → name 0x03/0xED → name_en 0x12/0x54 → save 0x03/0xEA (slot 1~20 as-is; 0 is reserved and ACKs 03) → END1 → RESTORE → END2, per the firmware log; cfg_id 0x12/0x10 and category 0x12/0x24 are not sent until their values are defined.
- EQ shows only the controls its band type uses (CUT: cut freq + roll off; SHELF: shelf gain + freq); hidden bytes keep their values.
- Choosing a model in Amp/Cab/Dist turns every sibling ON/OFF byte OFF and the chosen one ON in the route, then refreshes the slot, because only one model per category may be on.
- The effects editor is a window over home, never a full-screen view.
- Home (src/components/home) stays mounted while effects are open; entering effects always sends 0x03/0x9C 00 (manual mode). Wallpaper egg remains only in effects. Protocol notes: src/components/home/AGENTS.md.


- Manual GET uses the shared queue without applying replies.

- Connection synchronization is GET-only through the shared paced queue; decode each supported parameter and slot independently and apply no stale connection result, so one missing response never suppresses valid neighbours.
- Native string sensitivity and mute-enable are separate scene fields; never infer RAPR control points or noise-mask from their single-byte replies, because the protocols describe distinct settings.
- ACC parameter reads (0x71) send inst+tilex(1)+slot and gain reads (0x79) inst+id, as the V6 workbook defines them; algorithm and enable stay separate reads, and the write transport is unchanged because changing readback does not authorize changing device writes.
- Every home mixer strip, bass included, uses the guitar mixer (protocol/mixer.ts: SET then 0x68 refresh, read after connect sync and on play-mode change), because the app has no MIDI output.
- Left-hand tuning (protocol/leftHand.ts, OP 0x0E 0x1B/0x1C target 01) is a hardware setting read when its panel opens and written on release; it never enters a scene.
- USB reply matching accepts subdevice sources with valid CRC, host destination, OP/CMD and exact sequence; do not add command-only fallback because delayed replies could overwrite newer state.

- The route preserves FX selection across window mounts; disconnect resets runtime values after the sweep without hardware writes or template deletion.

- ConnectionBar keeps remembered selection separate from active ports, with explicit connect controls and live port switching; MIDI helpers in src/lib/midiPort.ts never connect during preference restoration.

- Native serial reception is a host reader thread pushing session-tagged serialData/serialClosed events; the page never polls, because page timers are throttled; a drop is declared only on a hard read error, a missing device node or a persistent stall, and its reason is logged.

- Native diagnostics go through ab::DiagLog (plain C++17, own writer thread, 50 MB × 20 volumes); the host records raw TX/RX/MIDI IN and the page forwards only non-frame log lines via diagLog, so logging never blocks I/O or duplicates frames.
- macOS builds set deployment target 13.0 and arm64+x86_64 before project(), and the standalone UI build targets chrome120 + safari16.4, because an unset target only runs on the build machine's macOS or newer.

- Performance feedback consumes documented serial reports only, never MIDI or polling; neck geometry and physical highlights share the same taper so display cannot drift from the line art.

- Disc RHY uses creationHardware.ts and the serial resource queue (USE/IMPORT, BE ordinals, no blind retries), preventing interleaved writes.
- Disc documents use IDs starting at 150001 in discLibrary.ts, with a canonical alias for legacy 0x40000000 IDs; JUCE persists discs.json (browser session-only), and reports match kind/identity without writing back or replacing dirty drafts, so upgrades preserve saved discs.

- Arcade is report-only; no I/O.

- USB uses TEST_PC 0x0B: APP broke reports; keep exact ACKs, no heartbeat.
