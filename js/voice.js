// Records from the microphone and turns the recording into a small WAV file.
// The iPhone records in a format that Gemini does not accept, so the conversion happens here.

const RATE = 16000;
export const MAX_SECONDS = 60;

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

// Returns { stop, cancel }. stop() gives the WAV file.
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
  const ended = new Promise((resolve) => { recorder.addEventListener('stop', resolve, { once: true }); });
  recorder.start();
  const finish = async () => {
    if (recorder.state !== 'inactive') recorder.stop();
    await ended;
    for (const track of stream.getTracks()) track.stop();
  };
  return {
    cancel: finish,
    stop: async () => {
      await finish();
      return toWav(await new Blob(chunks, { type: recorder.mimeType }).arrayBuffer());
    },
  };
}

async function toWav(encoded) {
  const context = new AudioContext();
  let sound;
  try { sound = await context.decodeAudioData(encoded); } finally { context.close(); }
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(Math.min(sound.duration, MAX_SECONDS + 1) * RATE)), RATE);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const write = (offset, word) => [...word].forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample)) * 32767, true));
  return new Blob([view], { type: 'audio/wav' });
}
