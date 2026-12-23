# Sound Sabotage — sound collection

Content preparation for [#122](https://github.com/DenisTimofijuk/PartyHub/issues/122). No game is registered yet.

## Collect the recordings

1. Open [scenarios.json](scenarios.json). It is both the collection checklist and the future server-side content map. Each scenario references six sound IDs: four characteristic recordings and two shared with its related scenario. There are ten scenarios and 50 distinct recordings to collect.
2. Search [BigSoundBank](https://bigsoundbank.com/advanced-search.html) (filter CC0) using the English sound label. If needed, use [Freesound](https://freesound.org/) with its CC0 filter. Issue #122 contains some specific starting links.
3. Listen to the recording. Prefer recognizable isolated effects, around 3–8 seconds where practical, with no recognizable music, branded jingles or private speech. Avoid recordings that explicitly announce the answer (such as a station or airport name). Use a generic announcement for that sound slot.
4. Save the MP3 using the exact `file` name in the map, under [public/sound-sabotage/sounds/](../../../../../public/sound-sabotage/sounds/). Do not rename a WAV file to .mp3; choose MP3 at download or export it properly. If the matching clip cannot be found, leave the slot empty rather than mislabeling a different sound. Discuss substitutions in #122.
5. For each file, replace `"source": null` with the actual recording's provenance, for example:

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

- `scenarios[].soundIds` lists the appropriate sounds for the target. `relatedScenarioId` identifies a plausible mistaken answer; it is not a finalized game-rule contract.
- `sounds` is the single list of IDs, exact file names, English/Lithuanian labels, and provenance. Shared sounds are stored once. The eventual shared display will play the named local MP3, while phones show only permitted labels.
- `source: null` means uncollected or unverified. All entries start in that state; this is a requested collection, not an inventory of actual downloads. A later implementation must use only verified, present audio and keep scenario selection/private information server-side.

No streaming service, importer, asset conversion script or runtime API is needed for this collection stage. Once the files are available, verify the sound quality, coverage and gameplay separately.
