import 'dart:math' as math;
import 'dart:typed_data';

/// Little-endian PCM16 mono bytes -> Float32 samples in [-1, 1].
Float32List pcm16ToFloat32(Uint8List bytes) {
  final n = bytes.lengthInBytes ~/ 2;
  final out = Float32List(n);
  final data = ByteData.sublistView(bytes);
  for (var i = 0; i < n; i++) {
    out[i] = data.getInt16(i * 2, Endian.little) / 32768.0;
  }
  return out;
}

/// Root-mean-square level of a block (0..1).
double rms(Float32List s) {
  if (s.isEmpty) return 0;
  var sum = 0.0;
  for (final v in s) {
    sum += v * v;
  }
  return math.sqrt(sum / s.length);
}

/// Joins chunks into one contiguous buffer.
Float32List concat(List<Float32List> chunks) {
  final total = chunks.fold<int>(0, (a, c) => a + c.length);
  final out = Float32List(total);
  var o = 0;
  for (final c in chunks) {
    out.setAll(o, c);
    o += c.length;
  }
  return out;
}

/// Wraps little-endian PCM16 mono bytes into an in-memory WAV file.
Uint8List pcm16ToWav(Uint8List pcm, {int sampleRate = 16000}) {
  final h = ByteData(44);
  void ascii(int o, String s) {
    for (var i = 0; i < s.length; i++) {
      h.setUint8(o + i, s.codeUnitAt(i));
    }
  }

  ascii(0, 'RIFF');
  h.setUint32(4, 36 + pcm.length, Endian.little);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  h.setUint32(16, 16, Endian.little);
  h.setUint16(20, 1, Endian.little); // PCM
  h.setUint16(22, 1, Endian.little); // mono
  h.setUint32(24, sampleRate, Endian.little);
  h.setUint32(28, sampleRate * 2, Endian.little);
  h.setUint16(32, 2, Endian.little);
  h.setUint16(34, 16, Endian.little);
  ascii(36, 'data');
  h.setUint32(40, pcm.length, Endian.little);
  final out = Uint8List(44 + pcm.length);
  out.setAll(0, h.buffer.asUint8List());
  out.setAll(44, pcm);
  return out;
}
