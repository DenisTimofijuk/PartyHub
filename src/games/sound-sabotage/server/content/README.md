# Sound Sabotage — sound collection

Content preparation for [#122](https://github.com/DenisTimofijuk/PartyHub/issues/122). The collection is now supplied by the owner; the game uses the mapped local MP3s.

## Collect the recordings

1. Open [scenarios.json](scenarios.json). It is both the collection checklist and the future server-side content map. Each scenario contains six core sound IDs, a separate sabotage sound pool, eight Easy guessing options and five Hard guessing options. There are ten scenarios and 50 distinct recordings to collect.
2. Search [BigSoundBank](https://bigsoundbank.com/advanced-search.html) (filter CC0) using the English sound label. If needed, use [Freesound](https://freesound.org/) with its CC0 filter. Issue #122 contains some specific starting links.
3. Listen to the recording. Prefer recognizable isolated effects, around 3–8 seconds where practical, with no recognizable music, branded jingles or private speech. Avoid recordings that explicitly announce the answer (such as a station or airport name). Use a generic announcement for that sound slot.
4. Save the MP3 using the exact `file` name in the map, under [public/sound-sabotage/sounds/](../../../../../public/sound-sabotage/sounds/). Do not rename a WAV file to .mp3; choose MP3 at download or export it properly. If the matching clip cannot be found, leave the slot empty rather than mislabeling a different sound. Discuss substitutions in #122.
5. Before adding audio to this public repository, verify that the specific recording permits redistribution. Prefer CC0. Record applicable licensing and attribution in #122 rather than adding unused provenance fields to the runtime map. Keep uncleared downloads outside the repository.

## Map and storage

- `scenarios[].soundIds`: legitimate sounds for the actual location. `sabotageSoundIds`: independent pool of plausible misleading or contrasting sounds, without duplicate or core IDs. Both modes show all core sounds and randomly sample from the sabotage pool, capped at 15 total cards (normally six core + nine sabotage).
- `easyModeBilingualWrongAnswers` and `hardModeBilingualWrongAnswers`: lists of wrong answers, each a simple bilingual string in the format `"English / Lithuanian"`. They do not refer to scenario IDs or require their own sound collections. Supply at least three distinct wrong answers in each list; do not include the correct answer. Easy should have contrasting places, Hard related but audibly distinguishable places. The server samples three, shuffles them with the target, and privately tells the saboteurs one of the wrong answers.
- Tune these three lists independently, but consider whether the whole collection offers reasonable cues for the guessing options. There is intentionally no automatic per-answer audio mapping or acoustic distinction check. Designer bots choose available core sounds; saboteur bots choose available sabotage sounds. They fall back to another unreserved sound if necessary. Humans may pick any unused sound. Selecting a non-core sound as a human designer counts toward the accidental sabotage award only in a completed round. Core membership is a reference for discussion, not proof that other sounds are wrong.
- `sounds` contains IDs, exact file names and English/Lithuanian labels. Shared recordings are stored once. Only the host display plays them, commanded by the listener’s phone. The round review of sound selections, authors and order is TV-only.
- The owner supplied and mapped 50 files and confirmed free use; individual redistribution rights have not been independently verified. Removing the unused source fields does not establish a license. The server checks mapped files and keeps the content map private.

No streaming service, importer, asset conversion script or runtime API is needed for this collection stage. Once the files are available, verify the sound quality, coverage and gameplay separately.
