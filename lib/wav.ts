const RATE = 16_000;
/** Even a quiet room is louder than this. Only a microphone that is switched off stays below it. */
const SILENCE = 0.002;

/** 16-bit mono samples with a WAV header in front. */
export function encodeWav(samples: Float32Array, rate = RATE): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([view.buffer as ArrayBuffer], { type: "audio/wav" });
}

const decode = async (clip: Blob) => new OfflineAudioContext(1, 1, RATE).decodeAudioData(await clip.arrayBuffer());

/** True only when the phone can read the clip and there is no sound in it at all. */
export async function isSilent(clip: Blob): Promise<boolean> {
  try {
    const samples = (await decode(clip)).getChannelData(0);
    return samples.length > 0 && samples.every((sample) => Math.abs(sample) < SILENCE);
  } catch {
    return false;
  }
}

/** Converts a recording on the phone. Every speech service reads WAV. Null when the phone cannot read the clip. */
export async function toWav(clip: Blob): Promise<Blob | null> {
  try {
    const decoded = await decode(clip);
    const context = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE);
    const source = context.createBufferSource();
    source.buffer = decoded;
    source.connect(context.destination);
    source.start();
    return encodeWav((await context.startRendering()).getChannelData(0));
  } catch {
    return null;
  }
}
