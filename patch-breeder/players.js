// Two ways to play and score a patch: the built-in synth, or a real one over MIDI and a microphone.
// Both have score(patch, target, note), which resolves to { score, mels, audio }.
import { SR, toSysex } from './dx7.js';
import { analyse, match, trim } from './analysis.js';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export class BuiltIn {
  constructor() {
    this.size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));   // patches played at once
    this.waiting = new Map();
    this.next = 0;
    this.workers = Array.from({ length: this.size }, () => {
      const w = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => { this.waiting.get(data.id).done(data); this.waiting.delete(data.id); };
      w.onerror = (e) => {
        for (const { fail } of this.waiting.values()) fail(new Error(e.message || 'The synth could not start.'));
        this.waiting.clear();
      };
      return w;
    });
  }
  score(patch, target, note) {
    const id = this.next++;
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail });
      this.workers[id % this.size].postMessage({ id, target, note, patch });
    });
  }
}

export class Microphone {
  // Browser voice clean-up would change the sound, so it's all turned off
  async open(deviceId) {
    this.close();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: {
      deviceId: deviceId ? { exact: deviceId } : undefined,
      echoCancellation: false, noiseSuppression: false, autoGainControl: false,
    } });
    this.context = new AudioContext();
    await this.context.resume();
    await this.context.audioWorklet.addModule(new URL('capture.js', import.meta.url));
    const node = new AudioWorkletNode(this.context, 'capture', { numberOfOutputs: 0 });
    node.port.onmessage = ({ data }) => this.chunks?.push(data);
    this.context.createMediaStreamSource(this.stream).connect(node);
  }
  start() { this.chunks = []; }
  async stop() {
    const chunks = this.chunks, rate = this.context.sampleRate;
    this.chunks = null;
    const length = chunks.reduce((n, c) => n + c.length, 0);
    if (!length) return new Float32Array(0);
    const offline = new OfflineAudioContext(1, Math.ceil(length * SR / rate), SR);
    const buffer = offline.createBuffer(1, length, rate);
    let at = 0;
    for (const c of chunks) { buffer.copyToChannel(c, 0, at); at += c.length; }
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0);
  }
  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.context?.close();
    this.stream = this.context = this.chunks = null;
  }
}

export class Hardware {
  size = 1;
  channel = 0;
  constructor(mic) { this.mic = mic; }
  async connect() {
    if (!navigator.requestMIDIAccess) throw new Error('This browser has no MIDI support. Try Chrome, Edge or Firefox.');
    this.access ??= await navigator.requestMIDIAccess({ sysex: true });
    return [...this.access.outputs.values()];
  }
  choose(id) { this.output = this.access?.outputs.get(id); }
  send(patch) {
    if (!this.output || this.output.state === 'disconnected') throw new Error('No synth is connected. Choose a MIDI output.');
    this.output.send(toSysex(patch, this.channel));
  }
  async play(patch, { note, hold }) {
    this.send(patch);
    await wait(150);                       // a dump takes about 50 ms to send, then the synth has to load it
    const { output, channel } = this;
    output.send([0x90 | channel, note, 100]);
    try { await wait(hold * 1000); } finally { output.send([0x80 | channel, note, 0]); }
  }
  async score(patch, target, note) {
    this.mic.start();
    await this.play(patch, note);
    await wait((note.length - note.hold) * 1000 + 300);
    const heard = trim(await this.mic.stop(), note.length, false);
    const sound = analyse(heard);
    return { score: match(target, sound), mels: sound.mels, audio: heard };
  }
}
