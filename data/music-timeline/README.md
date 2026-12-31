# Music Timeline — offline song catalogues

Catalogue and offline playback for [#130](https://github.com/DenisTimofijuk/PartyHub/issues/130). See the [game and local media setup](../../README.md#music-timeline).

| Playlist | Songs | First-release years |
| --- | ---: | --- |
| [001 — Classic Pop & Rock](playlists/001-classic-pop-rock.csv) | 770 | 1950–2026 (10 per year) |
| [002 — Lithuanian Hits](playlists/002-lithuanian-hits.csv) | 200 | 1973–2026 (not every year) |

The international catalogue preserves the original 120 rows byte-for-byte, including the owner's actual filenames, and adds 650 candidates to reach 10 per year. The Lithuanian collection prioritizes recognizable Lithuanian-language songs across decades. Neither is a literal worldwide top-ten ranking. The newest songs have had less time to become classics.

**Review before importing:** the proposed dates are first-public-release candidates, not an independently verified discography. Inspect `recording_notes`, especially entries marked `REVIEW YEAR` (27 international additions and 172 Lithuanian entries), where the chart, original release and catalogue edition may differ. 2 international additions and 22 Lithuanian entries have no confidently matched cover link; the game uses its record icon if no local cover exists. The remaining cover links are matched catalogue references, not redistributed assets. The two playlists are loaded separately. The host chooses International or Lithuanian hits in the lobby; 001 is the default. Only installed tracks in the selected playlist are used. A malformed local CSV is reported for that playlist without disabling the other.

## Preparing the local collection

Open the UTF-8 CSV in a spreadsheet or text editor. Obtain the exact recording from your own authorized music collection. The year refers to that credited recording's **first public release**, including an album release earlier than its single, not the original composition, chart peak, later remaster or upload date. Use the notes to distinguish covers, re-recordings and versions.

Suggested local directory for this playlist (already Git-ignored and excluded from Docker builds):

```text
local-assets/music-timeline/001-classic-pop-rock/
    mt001-001.mp3
    mt001-001.jpg
    ...
local-assets/music-timeline/002-lithuanian-hits/
    mt002-001.mp3
    mt002-001.jpg
    ...
```

The `audio_file` and `cover_file` columns give the exact filenames. The original 120 entries contain the owner’s actual MP3 filenames; new entries use stable ID-based names; stable ID-based MP3 filenames remain supported as a fallback. Copy the locally edited CSV into the playlist directory under its original filename to override column E. The bundled CSV provides stable IDs and original metadata; local filenames only are overridden. MP3 audio is supported, plus JPEG, WebP or PNG cover images. The cover reference is the artwork URL returned by the matched catalogue edition, not necessarily the original single sleeve. Its accompanying release and track reference identify what the art represents. Use artwork you have permission to display, such as authorized local artwork accompanying your recording. The external references are for identification and manual review only, not for online playback, hotlinking in the game or redistributing cover assets. The game uses a local-only, read-only media directory; no recordings or copyrighted artwork belong in Git or a public image.

Add a new playlist directly to the mounted music root without rebuilding PartyHub. For example:

```text
local-assets/music-timeline/003-dance-hits/
    003-dance-hits.csv
    mt003-001.mp3
    mt003-001.jpg
```

The folder name becomes the display label, with a matching CSV basename (letters, digits, spaces, hyphens and underscores; up to 80 characters). New local playlists are discovered at startup; folders without the matching CSV are ignored. Save the spreadsheet as comma-delimited UTF-8 CSV, not `.xlsx`. Required columns are `id,artist,title,release_year,audio_file,cover_file` (empty cover is fine); the same full schema as the bundled catalogues is supported. Use a unique stable ID prefix for each playlist. For a new custom playlist the local CSV supplies the answer year and filenames. Existing bundled playlists remain unchanged: their optional local CSVs override filenames only. Keep the existing IDs and filenames unchanged even when sorting the rows or correcting metadata. Avoid duplicate recordings when extending the collection.

## Sources and year semantics

- **US Hot 100:** [Billboard chart](https://www.billboard.com/charts/hot-100/) and [historical weekly dataset](https://github.com/utdata/rwd-billboard-data/blob/main/data-out/hot-100-current.csv), retrieved 27 December 2026. Reported peaks are derived from matching the named recordings' chart entries, not release dates; the Hot 100 began in 1958. Some earlier recordings charted on reissue.
- **UK classic streams:** Official Charts Company's [most-streamed songs by year 1952–2022](https://www.officialcharts.com/chart-news/official-charts-and-bbc-radio-1-and-2-team-up-to-reveal-the-uks-official-most-streamed-songs-of-the-past-70-years__37723/) and [Top 300 songs of the 1970s–1990s](https://www.officialcharts.com/chart-news/the-top-300-most-streamed-songs-from-the-70s-80s-and-90s-revealed/). Numbers in the CSV refer to these specific lists, not combined global popularity. Additional historical and contemporary evidence is linked per row.
- **Matched metadata and art references:** [Apple iTunes Search API](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/), US storefront, queried 27 December 2026 for artist and title. The matched track/edition is included so the owner can inspect it; the catalogue date is recorded separately from the answer year. Apple artwork references are not a grant of rights for entertainment use. The catalogue itself contains metadata references only; cover images may be supplied separately for private use. No music or previews were downloaded by the application.
- **Year evidence:** `year_reference` links to the catalogue or a separate historical, artist, label or chart source when appropriate; `recording_notes` explains exceptions. The dates are researched catalogue metadata, not audio fingerprint verification. Before finalizing a quiz answer, check that the supplied file is the intended recording, especially for alternate takes and rerecordings. Same-recording remasters do not change the answer year. Where a catalogue disagrees with a stronger source, the answer follows that stronger source rather than silently adopting the catalogue date.

Additional sources used for #133 (29 December 2026):

- [Acoustic Music historical year-end charts](https://acousticmusic.org/year-end-charts-1950s/) and [transcribed Billboard year-end data](https://github.com/Nemcorp/TopSongsByYear/blob/main/data/billboard-year-end-1946-2025.json) for early period selection. Chart popularity does not prove first release.
- [Spotify top-10,000 dataset metadata snapshot](https://github.com/TinnTosi/spotify-data-analysis/blob/main/data/top_10000_1950-now.csv) ([original dataset](https://www.kaggle.com/datasets/joebeachcapital/top-10000-spotify-songs-1960-now)), joined to Billboard weekly chart history by artist/title, with album year within the first-chart year or the previous year. Popularity scores are from the dataset, not current live rankings. Later releases and older reissue matches were checked where apparent. Metadata links only, not Spotify previews.
- [Pakartot](https://www.pakartot.lt/) Lithuanian artist hit and album listings and [Music.lt era lists](https://music.lt/lietuviskos-dainos) for Lithuanian selection; additional recording/date sources are linked where available. Album and compilation dates may not be the original recording's first public release. The popularity evidence distinguishes listed hits from editorial selections. Do not treat a later compilation date as confirmed original release.

See the linked draft PR for the actual data and game checks.
