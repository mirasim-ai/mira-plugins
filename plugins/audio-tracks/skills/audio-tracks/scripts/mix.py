#!/usr/bin/env python3
"""Small helpers for *.mix.json multitrack projects. Standard library only.

  mix.py new <folder> [--name song] [files...]        write <folder>/<name>.mix.json over the sound files found there
  mix.py splice <dry.wav> <wet.wav> <out.wav> --from S --to S [--fade 0.01]
                                                      dry everywhere, wet between --from and --to (seconds in the file)
  mix.py propose <project.mix.json> <track id> <take.wav> --from S --to S [--note text]
                                                      attach the take to its track, for the person to compare and keep

No command changes a sound file that is already there.
"""
import argparse, json, os, re, sys, tempfile, wave
from pathlib import Path

SOUND = {'.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.oga', '.opus', '.aif', '.aiff'}
ORDER = ['vocal', 'vox', 'drum', 'bass', 'guitar', 'piano', 'key', 'synth', 'string', 'harmon', 'back']


def stop(message):
    sys.exit(f'mix.py: {message}')


def open_wav(path):
    try:
        w = wave.open(str(path), 'rb')
    except (wave.Error, EOFError) as e:
        stop(f'{path}: {e}. Convert it first: mirasim-ffmpeg -i "{path}" -c:a pcm_s24le <new name>.wav')
    except FileNotFoundError:
        stop(f'{path} is not there')
    if w.getsampwidth() not in (2, 3, 4):
        stop(f'{path} is {w.getsampwidth() * 8}-bit. Convert it first: mirasim-ffmpeg -i "{path}" -c:a pcm_s24le <new name>.wav')
    return w


def shape(w):
    return f'{w.getframerate()} Hz, {w.getnchannels()} ch, {w.getsampwidth() * 8}-bit'


def write_json(path, data):
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix='.mix-', suffix='.tmp')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    if path.exists():
        os.chmod(tmp, path.stat().st_mode & 0o777)
    else:
        os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def slug(name, used):
    base = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-') or f'track-{len(used) + 1}'
    out, n = base, 2
    while out in used:
        out, n = f'{base}-{n}', n + 1
    used.add(out)
    return out


def new(a):
    folder = Path(a.folder).resolve()
    if a.files:
        found = [Path(f).resolve() for f in a.files]
    else:
        found = [p for p in folder.rglob('*') if p.suffix.lower() in SOUND and len(p.relative_to(folder).parts) <= 2 and not p.name.startswith('.')]
        inside = [p for p in found if p.parent != folder]
        found = inside or found
    if not found:
        stop(f'no sound files in {folder}')
    outside = [p for p in found if folder not in p.parents]
    if outside:
        stop(f'{outside[0]} is not inside {folder}: the project can only use files of its own folder')
    rank = lambda p: next((i for i, w in enumerate(ORDER) if w in p.stem.lower()), len(ORDER))
    target = folder / f'{a.name or folder.name}.mix.json'
    if target.exists():
        stop(f'{target} is already there')
    used, tracks = set(), []
    for p in sorted(found, key=lambda p: (rank(p), p.name.lower())):
        tracks.append({'id': slug(re.sub(r'^\d+[\s._-]*', '', p.stem), used), 'name': re.sub(r'^\d+[\s._-]*', '', p.stem) or p.stem,
                       'file': p.relative_to(folder).as_posix(), 'gain': 0, 'pan': 0, 'mute': False, 'solo': False})
    write_json(target, {'version': 1, 'tracks': tracks})
    print(target)
    for t in tracks:
        print(f"  {t['id']}: {t['file']}")


def splice(a):
    out = Path(a.out)
    if out.exists():
        stop(f'{out} is already there: pick another name')
    dry, wet = open_wav(a.dry), open_wav(a.wet)
    if (dry.getframerate(), dry.getnchannels(), dry.getsampwidth()) != (wet.getframerate(), wet.getnchannels(), wet.getsampwidth()):
        stop(f'the two files differ: {a.dry} is {shape(dry)}, {a.wet} is {shape(wet)}. Render the wet one with the dry one\'s settings')
    rate, step = dry.getframerate(), dry.getnchannels() * dry.getsampwidth()
    s0, s1 = round(a.start * rate), min(round(a.end * rate), dry.getnframes())
    if not 0 <= s0 < s1:
        stop('--from must come before --to, both inside the file')
    if wet.getnframes() < s1:
        stop(f'{a.wet} ends at {wet.getnframes() / rate:.3f} s, before --to')
    data = bytearray(dry.readframes(dry.getnframes()))
    wet.setpos(s0)
    part = bytearray(wet.readframes(s1 - s0))
    size, chans, n = dry.getsampwidth(), dry.getnchannels(), s1 - s0
    ramp = min(round(a.fade * rate), n // 2)
    at = s0 * step
    for i in list(range(ramp)) + list(range(n - ramp, n)):  # blend the ends, so the joins do not click
        k = (min(i, n - 1 - i) + 1) / (ramp + 1)
        for c in range(chans):
            j = i * step + c * size
            d = int.from_bytes(data[at + j:at + j + size], 'little', signed=True)
            w = int.from_bytes(part[j:j + size], 'little', signed=True)
            part[j:j + size] = round(d + (w - d) * k).to_bytes(size, 'little', signed=True)
    same = data[at:at + n * step] == part
    data[at:at + n * step] = part
    with wave.open(str(out), 'wb') as f:
        f.setparams((chans, size, rate, 0, 'NONE', 'not compressed'))
        f.writeframes(bytes(data))
    print(f'{out}: {shape(dry)}, {len(data) // step / rate:.3f} s; changed only {s0 / rate:.3f}-{s1 / rate:.3f} s, every other sample is the original')
    if same:
        print('warning: the changed stretch is identical to the original')


def propose(a):
    project, take = Path(a.project).resolve(), Path(a.take).resolve()
    if not take.is_file():
        stop(f'{take} is not there')
    if project.parent not in take.parents:
        stop(f'{take} is not inside {project.parent}: put the take beside the track it replaces')
    data = json.loads(project.read_text(encoding='utf-8'))
    track = next((t for t in data.get('tracks', []) if t.get('id') == a.track), None)
    if not track:
        stop(f"no track '{a.track}'. The tracks: {', '.join(t.get('id', '?') for t in data.get('tracks', []))}")
    rel = take.relative_to(project.parent).as_posix()
    if rel == track.get('file'):
        stop('that is the file the track already plays')
    track['take'] = {'file': rel, 'from': round(a.start, 3), 'to': round(a.end, 3), **({'note': a.note} if a.note else {})}
    write_json(project, data)
    print(f"{project.name}: '{a.track}' now has a take to compare: {rel}, {a.start:g}-{a.end:g} s")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(required=True)
    q = s.add_parser('new'); q.add_argument('folder'); q.add_argument('files', nargs='*'); q.add_argument('--name'); q.set_defaults(run=new)
    q = s.add_parser('splice'); q.add_argument('dry'); q.add_argument('wet'); q.add_argument('out'); q.add_argument('--fade', type=float, default=0.01); q.set_defaults(run=splice)
    r = s.add_parser('propose'); r.add_argument('project'); r.add_argument('track'); r.add_argument('take'); r.add_argument('--note'); r.set_defaults(run=propose)
    for x in (q, r):
        x.add_argument('--from', dest='start', type=float, required=True); x.add_argument('--to', dest='end', type=float, required=True)
    a = p.parse_args()
    a.run(a)


main()
