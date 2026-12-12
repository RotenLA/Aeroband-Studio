- Guitar settings frames live in src/lib/protocol/guitarControls.ts (inst 0; tap MIDI enable and MPE bytes are inverted, 0=on) because the firmware table defines them that way.
- The AG2 string curve is a raw 108-byte RAPR…RPAR packet from src/lib/ag2Curve.ts sent via writeRaw, not an AG02 frame; curve endpoints are fixed at 0 and 127 by firmware.
- Home overlays sit in the approved render's 1672×941 frame (fx/fy in GuitarHome) over the bundled line art src/assets/home/guitar-line.webp, so they keep the render's positions at any size.
- Shared controls live in Controls.tsx; panels portal to body coordinates captured on the opening click without transform animation, avoiding first-frame jumps.
- Curve drafts use curveEditing.ts and send the latest raw packet only on release; simple presets affect ALL and advanced edits affect the chosen string or ALL.
- Tap display order is independent of firmware IDs; plate sounds remain sound IDs, and channel/velocity are explicitly shared since the workbook has no per-zone setters.
- Connection pushes the validated current guitar scene from guitarScene.ts before enabling editing; scene parameters never depend on unavailable GET replies or overwrite the effects chain.
- Foot controller logic lives in src/lib/pedal.ts (MIDI IN matching, actions, OP 0x03 commands); the home preview only triggers and editing happens in PedalWindow, so the home card stays a status surface.
- Guitar line art gets its chalk/erased look from an SVG filter in GuitarHome, never a redrawn bitmap, so hotspot geometry stays the same.
- Windows/panels mount through usePresence (src/hooks/usePresence.ts) so close plays the same fade as open; footswitch LED colour comes from actionColor in pedal.ts and the display follows it.
- Footswitch F is locked to tap tempo (LOCKED_IDS in pedal.ts, forced on load) because the hardware fixes it; each control has one action and both displays show its current runtime value.
- The home frame is the approved wall render (src/assets/home/studio-wall.webp, 1672×941, bundled locally); guitar art and hotspots are placed in its pixels via gX/gY/gArea so everything stays aligned at any size.
- Only the effects and pedal windows grow from / shrink into their card (the card hides while open); guitar-part panels just fade as frosted glass over the live wall. Growth lives in src/lib/expand.ts (FLIP, transform only); centre them with auto margins (no translate/transform) and apply the start transform inline before first paint, so the FLIP never stacks transforms or starts off the card.

- The home wall is one approved render that covers the stage edge to edge (guitar-wrap sized by container units, capped and shifted up slightly when cropping so the rack top and pedal bottom stay on screen); never blend a second copy or fade its edges, because seams duplicated the ceiling lights.

- Never use CSS translate to position effects/pedal windows: production compatibility transforms can survive animation teardown. Centre with auto margins; keep transform available to WAAPI (no important overrides).
- MIDI IN uses the JUCE host's native MIDI (midiList/midiOpen/midiClose + "midiIn" event) when present and Web MIDI only in browsers, because WKWebView has no Web MIDI and WebView2 prompts; device lists refresh on opening the connection card or using its scan control.
- Graphics tier lives in src/lib/renderTier.ts (GPU probe, frame-time probe for masked Apple GPUs); lite swaps the live chalk SVG filter for baked guitar-line-lite.webp and lighter blur. The only switch is the hidden Aeroband nameplate hit area.
- Serial ports are listed inside the connection card (useSerial.scanSerial); the browser can only list already-allowed ports, so 授权新串口 still uses the browser chooser.

- VinylPlayer never emits guitar protocol commands; real drum playback stays unavailable until source MIDI and mapping are supplied, so metadata is never misrepresented as playable grooves.
- Vinyl playback icons share one centred SVG geometry and grid alignment so shell and disc controls keep identical optical balance.

- Vinyl record artwork, label and number share the rotating layer; the stationary spindle playback button overlays its centre in both shell and orbit, so numbering rotates without moving the control.

- MIDI OUT uses JUCE or timestamped Web MIDI, separate from serial; drumPlayback defines beat-domain sections with explicit GM mappings to prevent guessed articulations.
