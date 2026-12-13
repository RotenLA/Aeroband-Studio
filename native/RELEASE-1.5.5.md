# Aeroband Studio 1.5.5

- Section requests splice the remaining FILL from the strictly next denominator beat and always enter their target on the next bar. Final-beat requests skip FILL; third-beat 4/4 requests play only the fourth-beat FILL.
- OUTRO splices its own first-bar remainder then plays its second bar; final-beat requests start a full two-bar OUTRO on the next bar. Bass ending root and silent INTRO-to-OUTRO remain unchanged.
- Break keeps the musical grid and source chord position running silently. Resume splices the remaining FILL; returning to the held section preserves chord position, choosing another section resets it at entry. No extra LED-phase reset.
- BASS disable, transport completion/halt and MIDI output close clear sustained mono sound state with CC64/123/120, plus explicit tracked Note Off in the engine. Native bridge validates those controls.

Includes modified source, regenerated offline UI, complete JUCE/WebView2 and Windows/macOS/Linux build scripts. Native system compilation and real sound-source listening require local verification. This is a source build ZIP, not a compiled installer.
