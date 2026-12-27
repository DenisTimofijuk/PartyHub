# Music Timeline — offline song catalogues

Catalogue and offline playback for [#130](https://github.com/DenisTimofijuk/PartyHub/issues/130). See the [game and local media setup](../../README.md#music-timeline).

| Playlist | Songs | First-release years |
| --- | ---: | --- |
| [001 — Classic Pop & Rock](playlists/001-classic-pop-rock.csv) | 120 | 1950–2026 (every year represented) |

This independently curated starter pack emphasizes recognizable rock, rock-and-roll, pop, soul/disco and mainstream crossovers. It gives each year at least one representative and adds 43 classics, mainly from the 1960s–1990s. Chart and retrospective-streaming evidence supports the selection; this is not a literal worldwide ranking or a copy of a publisher's playlist. The newest songs have had less time to become classics.

## Preparing the local collection

Open the UTF-8 CSV in a spreadsheet or text editor. Obtain the exact recording from your own authorized music collection. The year refers to that credited recording's **first public release**, including an album release earlier than its single, not the original composition, chart peak, later remaster or upload date. Use the notes to distinguish covers, re-recordings and versions.

Suggested local directory for this playlist (already Git-ignored and excluded from Docker builds):

```text
local-assets/music-timeline/001-classic-pop-rock/
    mt001-001.mp3
    mt001-001.jpg
    ...
```

The `audio_file` and `cover_file` columns give the exact filenames. The bundled catalogue now contains the owner’s actual MP3 filenames; stable ID-based MP3 filenames remain supported as a fallback. Copy the locally edited CSV into the playlist directory under its original filename to override column E. The bundled CSV provides stable IDs and original metadata; local filenames only are overridden. MP3 audio is supported, plus JPEG, WebP or PNG cover images. The cover reference is the artwork URL returned by the matched catalogue edition, not necessarily the original single sleeve. Its accompanying release and track reference identify what the art represents. Use artwork you have permission to display, such as authorized local artwork accompanying your recording. The external references are for identification and manual review only, not for online playback, hotlinking in the game or redistributing cover assets. The game uses a local-only, read-only media directory; no recordings or copyrighted artwork belong in Git or a public image.

Each future playlist gets its own CSV in `playlists/` and unique stable ID prefix. Keep the existing IDs and filenames unchanged even when sorting the rows or correcting metadata. Avoid duplicate recordings when extending the collection.

## Sources and year semantics

- **US Hot 100:** [Billboard chart](https://www.billboard.com/charts/hot-100/) and [historical weekly dataset](https://github.com/utdata/rwd-billboard-data/blob/main/data-out/hot-100-current.csv), retrieved 27 December 2026. Reported peaks are derived from matching the named recordings' chart entries, not release dates; the Hot 100 began in 1958. Some earlier recordings charted on reissue.
- **UK classic streams:** Official Charts Company's [most-streamed songs by year 1952–2022](https://www.officialcharts.com/chart-news/official-charts-and-bbc-radio-1-and-2-team-up-to-reveal-the-uks-official-most-streamed-songs-of-the-past-70-years__37723/) and [Top 300 songs of the 1970s–1990s](https://www.officialcharts.com/chart-news/the-top-300-most-streamed-songs-from-the-70s-80s-and-90s-revealed/). Numbers in the CSV refer to these specific lists, not combined global popularity. Additional historical and contemporary evidence is linked per row.
- **Matched metadata and art references:** [Apple iTunes Search API](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/), US storefront, queried 27 December 2026 for artist and title. The matched track/edition is included so the owner can inspect it; the catalogue date is recorded separately from the answer year. Apple artwork references are not a grant of rights for entertainment use. The catalogue itself contains metadata references only; cover images may be supplied separately for private use. No music or previews were downloaded by the application.
- **Year evidence:** `year_reference` links to the catalogue or a separate historical, artist, label or chart source when appropriate; `recording_notes` explains exceptions. The dates are researched catalogue metadata, not audio fingerprint verification. Before finalizing a quiz answer, check that the supplied file is the intended recording, especially for alternate takes and rerecordings. Same-recording remasters do not change the answer year. Where a catalogue disagrees with a stronger source, the answer follows that stronger source rather than silently adopting the catalogue date.

See the linked draft PR for the actual data and game checks.
