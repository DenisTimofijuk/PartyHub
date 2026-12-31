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

### 1. Git project: bundled default catalogues

Keep these two files in the repository:

```text
data/music-timeline/playlists/
    001-classic-pop-rock.csv
    002-lithuanian-hits.csv
```

The production build copies the CSVs into the server's bundled content directory. They are required default catalogues; do not move or remove them. The build does **not** require any MP3s, cover images or custom playlist CSVs. A change to these bundled files requires a rebuild and server/container restart.

### 2. NAS or local storage: actual media and custom playlists

For TrueNAS, use the application's existing `assets/music-timeline/` directory on the NAS. Mount that music root read-only at `/app/local-assets/music-timeline` inside the container (or set `PARTYHUB_MUSIC_DIR` to the actual mount target). For local `npm run start` testing, use `local-assets/music-timeline/` in the project instead.

```text
music-timeline/
    001-classic-pop-rock/
        001-classic-pop-rock.csv   # optional filename override
        mt001-001.mp3             # or the actual name in column E
        mt001-001.jpg             # optional cover
        ...
    002-lithuanian-hits/
        002-lithuanian-hits.csv   # optional filename override
        mt002-001.mp3             # or the actual name in column E
        mt002-001.jpg             # optional cover
        ...
    003-dance-hits/
        003-dance-hits.csv        # required for a new custom playlist
        mt003-001.mp3
        mt003-001.jpg             # optional cover
        ...
```

**Existing bundled playlists (001 and 002):** keep your current filenames. The bundled CSV supplies the stable IDs, release years and metadata, plus the default filename mappings. There is no need to copy these CSVs to the NAS unless you want to override filenames locally. If needed, put the edited CSV inside its matching playlist folder under its original filename. Only `audio_file` and `cover_file` mappings are overridden; changes to local answer years are not used. Stable ID-based MP3 names, such as `mt001-001.mp3`, also work as a fallback when no explicit local override exists.

**New custom playlists (003 onward):** give each playlist its own folder and a CSV with the exact same base name. The folder name becomes its display label. Use letters, digits, spaces, hyphens and underscores; up to 80 characters. Folders without a matching CSV are ignored. For a new local playlist, its CSV supplies the answer year, title, artist and filenames. You do not need to add the new CSV to Git or rebuild PartyHub.

### 3. CSV format and file mapping

Create or edit the CSV in Excel (or a text editor), then save as **UTF-8 comma-separated CSV**, not `.xlsx` or a semicolon-separated export. Use the existing catalogue header or the required minimum of six columns:

```csv
id,artist,title,release_year,audio_file,cover_file
mt003-001,Example Artist,Example Song,1999,example.mp3,example.jpg
```

- Column E (`audio_file`) contains the exact MP3 filename, not a path or URL.
- `cover_file` contains the exact local image filename, or leave it empty. JPEG, WebP and PNG are supported.
- Use unique stable song IDs across playlists and preserve them when sorting or correcting metadata.
- Supply the exact recording version and its first public release year. Do not mix in alternate recordings merely because their names match.

Cover references in the bundled catalogues identify a matched catalogue edition, not necessarily its original single sleeve. Use artwork that you have permission to display; external links are for identification and manual review, not online playback or hotlinking. Music and cover assets belong in the read-only local media directory, not in Git or a public image.

### 4. Reload and verify

Restart PartyHub after adding/removing local media, creating a playlist or editing its local CSV. The app scans at server startup, not on browser refresh. After the first build containing playlist discovery, future custom playlists require only a restart, not a Docker rebuild. Open the host lobby and choose **Grojaraštis / Playlist**. Each option shows installed/total songs. Missing MP3s are excluded, missing covers use a record icon, and a malformed local CSV is reported only for its own playlist. A match needs enough installed songs for one starter plus all scheduled turns.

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
