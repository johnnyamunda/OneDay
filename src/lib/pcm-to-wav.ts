/**
 * Wraps raw 16-bit signed linear PCM audio (returned by Gemini TTS) into a valid WAV Buffer.
 */
export function pcmToWavBuffer(
  pcmData: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmData.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM)
  header.writeUInt16LE(1, 20); // AudioFormat (1 = PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmData]);
}

export interface WavIntegrityResult {
  ok: boolean;
  durationSec: number;
  trailingSilenceSec: number;
  maxInternalSilenceSec: number;
  silentRatio: number;
  reason?: string;
}

const SILENCE_RMS_THRESHOLD = 200;

function findWavDataChunk(
  wavBuffer: Buffer
): { offset: number; size: number } | null {
  if (wavBuffer.length < 44 || wavBuffer.toString("ascii", 0, 4) !== "RIFF") {
    return null;
  }

  let cursor = 12;
  while (cursor + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString("ascii", cursor, cursor + 4);
    const chunkSize = wavBuffer.readUInt32LE(cursor + 4);
    if (chunkId === "data") {
      const offset = cursor + 8;
      const size = Math.min(chunkSize, wavBuffer.length - offset);
      return { offset, size };
    }
    const next = cursor + 8 + chunkSize + (chunkSize % 2);
    if (next <= cursor) break;
    cursor = next;
  }

  const fallbackIdx = wavBuffer.indexOf("data", 12);
  if (fallbackIdx >= 0 && fallbackIdx + 8 <= wavBuffer.length) {
    const offset = fallbackIdx + 8;
    const size = Math.min(
      wavBuffer.readUInt32LE(fallbackIdx + 4),
      wavBuffer.length - offset
    );
    return { offset, size };
  }

  return null;
}

/**
 * Checks a 16-bit PCM WAV buffer for mid-stream silence collapses or truncation
 * (e.g., Gemini preview TTS returning HTTP 200 with trailing dead air).
 */
export function validateWavSpeechIntegrity(
  wavBuffer: Buffer
): WavIntegrityResult {
  const dataChunk = findWavDataChunk(wavBuffer);
  if (!dataChunk) {
    return {
      ok: false,
      durationSec: 0,
      trailingSilenceSec: 0,
      maxInternalSilenceSec: 0,
      silentRatio: 1,
      reason: "Invalid WAV header",
    };
  }

  const numChannels = wavBuffer.readUInt16LE(22);
  const sampleRate = wavBuffer.readUInt32LE(24);
  const bitsPerSample = wavBuffer.readUInt16LE(34);

  if (bitsPerSample !== 16 || sampleRate <= 0 || numChannels <= 0) {
    return {
      ok: true,
      durationSec: 0,
      trailingSilenceSec: 0,
      maxInternalSilenceSec: 0,
      silentRatio: 0,
    };
  }

  const bytesPerSample = 2;
  const bytesPerSec = sampleRate * numChannels * bytesPerSample;
  const durationSec = dataChunk.size / bytesPerSec;

  if (durationSec < 2) {
    return {
      ok: false,
      durationSec,
      trailingSilenceSec: 0,
      maxInternalSilenceSec: 0,
      silentRatio: 0,
      reason: "Audio too short",
    };
  }

  const minWindowBytes = Math.floor(bytesPerSec * 0.25);
  const windowSilent: boolean[] = [];
  const dataEnd = dataChunk.offset + dataChunk.size;

  for (let off = dataChunk.offset; off < dataEnd; off += bytesPerSec) {
    const end = Math.min(dataEnd, off + bytesPerSec);
    if (end - off < minWindowBytes) break;

    let sumSq = 0;
    let count = 0;
    for (let i = off; i + 1 < end; i += 2) {
      const sample = wavBuffer.readInt16LE(i);
      sumSq += sample * sample;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    windowSilent.push(rms < SILENCE_RMS_THRESHOLD);
  }

  const totalWindows = windowSilent.length;
  if (totalWindows === 0) {
    return {
      ok: false,
      durationSec,
      trailingSilenceSec: 0,
      maxInternalSilenceSec: 0,
      silentRatio: 1,
      reason: "Audio too short",
    };
  }

  let trailingSilenceSec = 0;
  for (let i = totalWindows - 1; i >= 0; i--) {
    if (windowSilent[i]) trailingSilenceSec += 1;
    else break;
  }

  let maxInternalSilenceSec = 0;
  let currentRun = 0;
  let silentCount = 0;
  for (const isSilent of windowSilent) {
    if (isSilent) {
      silentCount += 1;
      currentRun += 1;
      if (currentRun > maxInternalSilenceSec) {
        maxInternalSilenceSec = currentRun;
      }
    } else {
      currentRun = 0;
    }
  }

  const silentRatio = silentCount / totalWindows;

  if (trailingSilenceSec >= 10) {
    return {
      ok: false,
      durationSec,
      trailingSilenceSec,
      maxInternalSilenceSec,
      silentRatio,
      reason: "Audio cut off early with trailing silence",
    };
  }

  if (maxInternalSilenceSec >= 12) {
    return {
      ok: false,
      durationSec,
      trailingSilenceSec,
      maxInternalSilenceSec,
      silentRatio,
      reason: "Audio dropped into sustained silence mid-reading",
    };
  }

  if (durationSec >= 15 && silentRatio > 0.45) {
    return {
      ok: false,
      durationSec,
      trailingSilenceSec,
      maxInternalSilenceSec,
      silentRatio,
      reason: "Audio is mostly silent",
    };
  }

  return {
    ok: true,
    durationSec,
    trailingSilenceSec,
    maxInternalSilenceSec,
    silentRatio,
  };
}
