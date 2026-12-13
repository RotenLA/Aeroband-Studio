# Aeroband Studio 1.5.4

- Verse with substantial Slap or measured Walking features constrains chorus and bridge to the same features. Walking is derived from quarter-note stepwise motion, not a claimed database tag. Sparse, long-note material receives selection penalties; source evidence is retained in bassSources.json. Unverified rich progressions remain deferred.
- The chord/bass timeline continues through automatic drum repetitions and while BASS is off. Eight-bar chord pages do not change four-bar drum loops. Explicit section changes/restarts reset the page timeline; INTRO remains silent.
- OUTRO continues the source loop and its current harmony only through the first tail bar (including a spliced remainder). At the second tail bar, it ends previous bass notes and plays the source page's first chord root for one bar, or until a second-bar Foot44. INTRO directly into OUTRO stays fully bass silent. Drum tail Note44 cleaning remains unchanged.
- Default zero-based bass channel 6, technique scaling, octave protection, Break Note8 and guitar protocol remain unchanged.

Includes source, rebuilt offline UI, JUCE/WebView2 dependencies and one-click Windows/macOS/Linux build scripts. Native compilation and actual external sound-source listening require local verification. This is a desktop source build package, not a compiled or signed installer.
