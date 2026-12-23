# Sound Sabotage — sound collection

Content preparation for [#122](https://github.com/DenisTimofijuk/PartyHub/issues/122). The collection is now supplied by the owner; the game uses the mapped local MP3s.

## Collect the recordings

1. Open [scenarios.json](scenarios.json). It is both the collection checklist and the future server-side content map. Each scenario references six core sound IDs, eight contrasting Easy alternatives and five curated Hard alternatives. There are ten scenarios and 50 distinct recordings to collect.
2. Search [BigSoundBank](https://bigsoundbank.com/advanced-search.html) (filter CC0) using the English sound label. If needed, use [Freesound](https://freesound.org/) with its CC0 filter. Issue #122 contains some specific starting links.
3. Listen to the recording. Prefer recognizable isolated effects, around 3–8 seconds where practical, with no recognizable music, branded jingles or private speech. Avoid recordings that explicitly announce the answer (such as a station or airport name). Use a generic announcement for that sound slot.
4. Save the MP3 using the exact `file` name in the map, under [public/sound-sabotage/sounds/](../../../../../public/sound-sabotage/sounds/). Do not rename a WAV file to .mp3; choose MP3 at download or export it properly. If the matching clip cannot be found, leave the slot empty rather than mislabeling a different sound. Discuss substitutions in #122.
5. When provenance is available, replace `"source": null` with the actual recording's provenance, for example:

   ```json
   {
     "url": "https://example.org/actual-recording",
     "author": "Actual creator",
     "license": "CC0-1.0",
     "edits": "Trimmed to 6 seconds"
   }
   ```

   The example is illustrative, not a source or a license claim. Use `"edits": "None"` for unchanged recordings. Prefer CC0. Before committing audio to this public repository, verify the specific recording permits redistribution. For anything else, discuss the license in #122 first; keep uncleared downloads outside the repository. No need to compute hashes manually now.

## Map and storage

- `scenarios[].soundIds` lists the six core sounds for the true target. `easyAlternatives` references eight contrasting playable scenario IDs (no shared core sound IDs with the target); `hardAlternatives` contains five curated bilingual locations with plausible shared and distinguishing sound IDs. Hard alternatives do not need to be playable targets. Choose three alternatives from the chosen difficulty and shuffle them with the true target. Hard only permits combinations where every answer has at least two mapped sounds that are absent from all three other answers, with at most 15 total sound options. All saboteurs receive one of those selected wrong answers privately.
- Everyone contributing receives the same shuffled board. Easy uses all target sounds plus three random sounds from each selected alternative to limit phone scrolling; Hard uses the union of target and selected alternative sounds; no unrelated filler. Bots prefer distinguishing cues for their own intended answer, falling back to other available appropriate sounds. Classifications remain server-side until the round is revealed. A human non-saboteur selecting a sound outside the target's core list contributes to the accidental sabotage award only in a completed round. Core membership is a reference for discussion, not proof that other sounds are wrong.
- Choose hard alternatives by what can actually be heard, not by similar names. For example, a café and a hotel breakfast room share cups and cutlery, but a coffee grinder and milk steaming versus luggage and hallway footsteps give meaningful clues. A bakery and a dessert shop with nearly identical mapped sounds are not good competing answers. A beach, harbour, campsite and seaside café share outdoor/coastal context but offer distinct cues. The combination check measures mapped acoustic contrast, not how recognizable recordings are or how players interpret combinations; physical playtesting remains essential.
- `sounds` is the single list of IDs, exact file names, English/Lithuanian labels, and provenance. Shared sounds are stored once. Only the host display plays the recordings, commanded by the listener’s phone; contributors see only permitted labels.
- `source: null` means individual provenance was not recorded. The owner supplied and mapped 50 files and confirmed free use; redistribution rights have not been independently verified. The game verifies that all mapped files exist and keeps scenario/private information server-side. Do not treat the absence of source metadata as a licensing grant.

No streaming service, importer, asset conversion script or runtime API is needed for this collection stage. Once the files are available, verify the sound quality, coverage and gameplay separately.
