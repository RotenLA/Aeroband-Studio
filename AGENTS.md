# Architecture
- Keep preset JSON as slot/algo/parameter hex rows; create AG02 frames at runtime so transaction IDs and CRCs are never persisted.
- Route all Web Serial and JUCE serial traffic through the same browser protocol engine so native and web behavior stay identical.
- Use a JUCE GUI host with embedded SPA resources and native serial I/O, without audio drivers, because this app controls external DSP only.
- AG02 CRC-8 uses poly 0x07, init/xorout 0, no reflection; workbook example frames serve as regression vectors.
