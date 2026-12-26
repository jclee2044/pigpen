"""In-memory clip decoding and single-flight local Parakeet transcription."""
from functools import cache
import logging
from pathlib import Path
from shutil import which
import subprocess
from threading import Lock

from .errors import DomainError

MAX_BYTES = 2 * 1024 * 1024
FORMATS = {'audio/mp4': 'mov', 'audio/webm': 'matroska', 'audio/ogg': 'ogg'}
MODEL = Path(__file__).resolve().parents[1] / '.dictation-model'
SAMPLE_RATE = 16000
_slot = Lock()


@cache
def recognizer():
    files = {key: str(MODEL / f'{key}.int8.onnx') for key in ('encoder', 'decoder', 'joiner')}
    files['tokens'] = str(MODEL / 'tokens.txt')
    if not all(Path(name).is_file() for name in files.values()):
        raise FileNotFoundError('Missing Parakeet model files')
    import sherpa_onnx
    return sherpa_onnx.OfflineRecognizer.from_transducer(
        **files, model_type='nemo_transducer', provider='cpu', num_threads=2)


def warm_up():
    try:
        recognizer()
    except (ImportError, OSError, RuntimeError, ValueError):
        logging.getLogger(__name__).warning('Dictation unavailable. Check the Parakeet installation.')


def ready():
    return bool(recognizer.cache_info().currsize and which('ffmpeg'))


def decode(clip, media_type):
    # Limit demuxers and protocols to the actual recording format and stdin.
    command = [
        'ffmpeg', '-nostdin', '-v', 'error', '-protocol_whitelist', 'pipe',
        '-threads', '1', '-f', FORMATS[media_type], '-i', 'pipe:0', '-map', '0:a:0',
        '-t', '31', '-ac', '1', '-ar', str(SAMPLE_RATE), '-f', 's16le', 'pipe:1',
    ]
    try:
        pcm = subprocess.run(command, input=clip, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                             check=True, timeout=10).stdout
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise DomainError('invalid_audio', 'Could not decode this recording. Try recording again.', 415) from None
    if len(pcm) < SAMPLE_RATE // 5:
        raise DomainError('short_audio', 'The recording was too short. Try again.')
    if len(pcm) >= 31 * SAMPLE_RATE * 2:
        raise DomainError('long_audio', 'Keep your recording to 30 seconds.')
    return pcm


def transcribe(clip, media_type):
    if not _slot.acquire(blocking=False):
        raise DomainError('dictation_busy', 'Dictation is busy. Try again in a moment.', 429)
    try:
        pcm = decode(clip, media_type)
        import numpy as np
        model = recognizer()
        stream = model.create_stream()
        stream.accept_waveform(SAMPLE_RATE, np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768)
        model.decode_stream(stream)
        text = stream.result.text.strip()
        if not text:
            raise DomainError('no_speech', 'No speech detected. Try recording again.')
        return text
    except (ImportError, OSError, RuntimeError, ValueError):
        raise DomainError('dictation_unavailable', 'Local dictation is unavailable. Try again later.', 503) from None
    finally:
        _slot.release()
