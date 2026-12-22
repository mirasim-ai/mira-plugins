---
name: audio-tracks
description: Work on multitrack audio projects (`*.mix.json`) that Mira shows as tracks - create one from a folder of stems, repair a passage of a track (harsh sibilance, noise, hum, clicks, clipping, level), change levels, pan, cuts, fades and EQ, or export the mix. Use when a message names a `.mix.json` file, a stem with a time range, or asks for 分轨, 混音, 修音, 降噪, 去齿音.
---

# Multitrack projects

The person sees the project in Mira: every track, its waveform, its settings. They hand you a passage with its place and what was measured, for example:

```
人声 1:12.4–1:18.9
night-drive.mix.json · stems/vocals.wav
5–9 kHz 比整轨高 14.3 dB，峰值 −2.7 dB

这一段齿音太刺，压下去，别动其他地方
```

Your work appears there as soon as the project file changes: a repair opens as before and after, side by side, and the person keeps it or drops it.

## Rules

- **Never change or replace a sound file that is there.** A repair is a new file beside the original: `stems/vocals.take2.wav`, then `take3`.
- **Change only what was asked.** Outside the passage every sample stays the original. `mix.py splice` guarantees that; a filter run over the whole file does not.
- **Same sample rate, channels and length** as the original, or the track drifts from the others.
- Levels, pan, mute, cuts, fades and EQ are numbers in the project file. Edit those there; do not render them into a new sound file.
- A time in the message is a time on the timeline. It is also the time in the file, unless the message gives a second one as 文件内 / "in the file": then that one is for the sound file.

## Repair a passage

`S` below is this skill's `scripts` folder. Use `mirasim-ffmpeg` when it is on PATH, else `ffmpeg`. Run the script with `python3 S/mix.py ...`, or `mirasim-python S/mix.py ...` where there is no python3.

1. **Measure first**, the passage and the rest of the track. The band in the message is where the difference is loudest, not where it starts: look above and below it. Repeat each filter three times, one pass lets the low voice through:
   `mirasim-ffmpeg -hide_banner -ss 72.4 -t 6.5 -i stems/vocals.wav -af "highpass=5000,highpass=5000,highpass=5000,lowpass=9000,lowpass=9000,lowpass=9000,volumedetect" -f null -`
   Short events (s sounds, clicks) hide in an average: look at `max_volume` too, or at 50 ms pieces.
2. **Know when it is enough**: the passage should sit with the rest of the same track - its s sounds as loud as the s sounds elsewhere, its noise floor as low - not lose the band altogether.
3. **Process the whole file into a temporary one** with the original's format (`-c:a pcm_s16le` / `pcm_s24le`, same `-ar`), and tune there until the numbers are right:
   - sibilance: turn down the highs only while they are too loud, and add that change to the untouched voice, so everything between the s sounds stays as it was:
     `-filter_complex "[0:a]asplit=2[a][b];[a]adelay=delays=960S:all=1[dry];[b]firequalizer=gain_entry='entry(0,-120);entry(3400,-120);entry(4000,0);entry(20000,0)':delay=0.02,asplit=2[h1][h2];[h1]acompressor=threshold=0.07:ratio=6:attack=0.5:release=40:knee=2[c];[h2]aeval=-val(0):c=same[n];[dry][c][n]amix=inputs=3:normalize=0,atrim=start_sample=960"`
     Both `960` are 0.02 s in samples: 960 at 48 kHz, 882 at 44.1, 480 at 24. For a stereo file use `aeval=-val(0)|-val(1)`. Move 3400/4000 to just under where the excess starts; the threshold decides how much. The `deesser` filter dulls the whole voice as easily as the s: check the peak and the lows if you use it.
   - steady noise, hiss: `afftdn=nr=12:nf=-40`; mains hum: `bandreject` at 50 or 60 Hz and its multiples, narrow
   - clicks: `adeclick`; clipping: `adeclip`, then bring the level back
   - level: `volume`, `acompressor`
4. **Take only the passage from it**, once, when it is right: `python3 S/mix.py splice stems/vocals.wav /tmp/wet.wav stems/vocals.take2.wav --from 72.4 --to 78.9`. Measure that file once more.
5. **Put it in front of the person**: `python3 S/mix.py propose night-drive.mix.json vocals stems/vocals.take2.wav --from 72.4 --to 78.9 --note "..."`, the note a few words in their language.
6. Say in a sentence or two what changed, by how much, and that the original is untouched. Do not switch the track to the take yourself: keeping it is theirs.

Sound files that are not PCM WAV (mp3, m4a, float WAV): convert the original to a PCM WAV first and use that as the dry side.

## Make a project

`python3 S/mix.py new <folder> --name song` writes `song.mix.json` over the sound files in the folder and the folders in it. Then give the tracks the names people use (`"name": "人声"`). The project can only use files inside its own folder. If one file is a finished mix of the others, leave it out.

## The project file

```json
{
  "version": 1,
  "tracks": [
    {
      "id": "vocals",
      "name": "人声",
      "file": "stems/vocals.wav",
      "gain": -2.4,
      "pan": 0,
      "mute": false,
      "solo": false,
      "clips": [{ "at": 0, "from": 0, "to": 104, "fadeIn": 0, "fadeOut": 2 }],
      "eq": [{ "type": "highpass", "freq": 90 }, { "type": "peak", "freq": 340, "gain": -3.4, "q": 1 }, { "type": "highshelf", "freq": 8000, "gain": 2 }],
      "take": { "file": "stems/vocals.take2.wav", "from": 72.4, "to": 78.9, "note": "De-essed" }
    }
  ]
}
```

- `file`: relative to the project's folder. `gain`: dB, -60 (silent) to 6. `pan`: -1 left to 1 right.
- `clips` (left out: the whole file): the stretch `from`-`to` of the file, placed `at` this time. Seconds. Clips of a track do not overlap. Fades are equal-power.
- `eq` types: `highpass`, `lowpass`, `peak`, `lowshelf`, `highshelf`, `notch`.
- `take`: a repair waiting to be judged, `from`-`to` in seconds of the file. `history`: the files earlier versions played.
- Read the file right before you change it, change only the keys you mean to, and keep every key you do not know: the person may be editing at the same moment.

## Export

The page exports a mix up to 100 MB by itself. For a longer one, render it with ffmpeg from the same numbers: per track `atrim` / `adelay` for the clips, `afade=curve=qsin`, `highpass` / `equalizer` / `highshelf`, `stereotools` or `pan`, `volume`, then `amix=normalize=0`. Write a new file beside the project, never over one that is there, and keep the peak under -0.3 dBFS.
