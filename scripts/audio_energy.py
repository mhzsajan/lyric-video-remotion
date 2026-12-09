"""audio_energy.py -- RMS loudness envelope of a song, for emphasis.

run:  py scripts/audio_energy.py <audio> <out.json> [--ffmpeg <path>]

Writes {"hop": 0.02, "rms": [...]} -- 50 values per second, one every 20 ms,
normalised to 0..1 by the 97th percentile (so one loud peak cannot flatten
everything else, and silence stays 0).

The lyric renderer uses it to decide which words were actually sung hardest
and which sections of the song are hot -- instead of guessing from text alone.

Deliberately standard library only: render.mjs probes for any Python on PATH
and the first one it finds may not have numpy installed.
"""
import array
import json
import os
import shutil
import subprocess
import sys
import tempfile

BUNDLED_FFMPEG = (
    r"C:\Users\Admin\tools\lyric-video-remotion"
    r"\node_modules\@remotion\compositor-win32-x64-msvc\ffmpeg.exe"
)


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        print("usage: audio_energy.py <audio> <out.json> [--ffmpeg <path>]")
        return 2
    audio, out = args[0], args[1]
    ffmpeg = "ffmpeg"
    if "--ffmpeg" in args:
        ffmpeg = args[args.index("--ffmpeg") + 1]
    elif not shutil.which(ffmpeg):
        ffmpeg = BUNDLED_FFMPEG

    tmp = tempfile.mktemp(suffix=".raw")
    subprocess.run(
        [ffmpeg, "-y", "-i", audio, "-ac", "1", "-ar", "16000", "-f", "s16le", tmp],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    with open(tmp, "rb") as f:
        raw = f.read()
    os.remove(tmp)

    samples = array.array("h")
    samples.frombytes(raw[: len(raw) - (len(raw) % 2)])

    hop = 320  # 20 ms at 16 kHz
    n = len(samples) // hop
    rms = []
    for i in range(n):
        start = i * hop
        s = 0
        for v in samples[start : start + hop]:
            s += v * v
        rms.append((s / hop) ** 0.5 / 32768.0)

    if rms:
        ordered = sorted(rms)
        peak = ordered[min(len(ordered) - 1, int(len(ordered) * 0.97))]
        if peak <= 0:
            peak = ordered[-1] or 1.0
        rms = [min(1.0, v / peak) for v in rms]

    json.dump({"hop": hop / 16000.0, "rms": [round(v, 3) for v in rms]}, open(out, "w"))
    print("energy frames:", len(rms))
    return 0


sys.exit(main())
