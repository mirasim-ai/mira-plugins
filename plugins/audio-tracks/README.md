# Tracks

English | [Chinese](README.zh-CN.md)

A multitrack audio project in Mira. Open a `.mix.json` file to see every stem of a song on one timeline, set how they sound together, hand a passage that needs repair to an agent, and compare the result before you keep it.

## Start a project

- Put the stems in a folder, ask an agent to make a project of them, or run **Make a multitrack project** on one of them. Or:
- Make an empty file named `song.mix.json` next to them and open it: the page lists the sound files it finds in the folder and imports them.

WAV, MP3, M4A/AAC, FLAC and Ogg open, whatever the system can decode. **Audio** in the header adds or removes files later.

## Adjust

| | |
|---|---|
| Overview | Level, mute and solo per track. Click a waveform to move the playhead, a name to open the track. |
| Track | Pan, and an equalizer over the track's own spectrum: drag a point, scroll to change its width, double-click to reset. |
| Clips | Drag across the waveform to select, then split, silence or fade. Click a clip to drag its edges and fade handles; `Delete` removes it. Double-click selects a whole clip. |
| Zoom | `Ctrl` or `Cmd` + scroll, or pinch; scroll sideways to move. |
| Keys | `Space` play, arrows move the playhead or the focused slider, `Cmd/Ctrl+Z` undo, `Esc` back. |

Everything is a number in the `.mix.json` file and is saved as you go. No sound file is ever changed.

**Export** renders the mix to a new WAV beside the project, 24-bit up to 100 MB and 16-bit up to the same size beyond that. If the sum would clip, the whole mix is turned down to -0.3 dBFS and the page says so.

## Repair with an agent

Select a passage. The page shows its spectrogram and what stands out beside the rest of the track, for example `5-9 kHz +13.9 dB`. **Hand to agent** puts the place, the file and the measurements into the message box; add what you want done and send it.

The bundled skill makes the agent write the repair to a new file, change only that passage, and attach it to the track. The page then opens both versions one above the other, with what was removed marked. Click either to hear it, then **Keep** or **Discard**.

## Permissions

- `artifact:read`, `artifact:write`: open the project, save it, write the exported mix.
- `artifact:folder`: read the stems in the project's folder. Nothing outside it.
- `artifact:handoff`: the **Make a multitrack project** action starts an agent turn. Repairs do not use it: the page only fills the message box, and you send.

The page has no network access and the plugin runs no program of its own.

## Not there yet

Splitting a finished song into stems, recording, plug-in effects, and automation curves.

## Development

```sh
mirasim-publish plugin dev plugins/audio-tracks
node --test tools/audio-tracks/test.mjs
```
