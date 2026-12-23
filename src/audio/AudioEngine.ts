import type { AudioEngineLike, SceneId, SfxName } from '../core/types';

const optionalBgm = Object.values(import.meta.glob<string>('/public/audio/bgm.mp3', {
  eager: true,
  import: 'default',
  query: '?url',
}))[0];

const profiles: Record<SceneId, { rain: number; rumble: number; cutoff: number }> = {
  1: { rain: 0.18, rumble: 0.05, cutoff: 18000 },
  2: { rain: 0.04, rumble: 0.24, cutoff: 18000 },
  3: { rain: 0.04, rumble: 0.18, cutoff: 16000 },
  4: { rain: 0.04, rumble: 0.20, cutoff: 18000 },
  5: { rain: 0.11, rumble: 0.06, cutoff: 18000 },
  6: { rain: 0.09, rumble: 0.03, cutoff: 18000 },
};
const pentatonic = [293.66, 349.23, 392, 440, 523.25, 587.33, 698.46] as const;
const masterLevel = 0.78;

type NoiseColor = 'white' | 'pink' | 'brown';
type Point = readonly [seconds: number, value: number];
type Voice = { source: AudioScheduledSourceNode; gain: AudioParam };

function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min;
}

function hold(param: AudioParam, now: number): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    const value = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
  }
}

function automate(param: AudioParam, start: number, points: readonly Point[]): void {
  const [first, ...rest] = points;
  param.setValueAtTime(first[1], start + first[0]);
  let previous = first[1];
  for (const [time, value] of rest) {
    if (previous > 0 && value > 0) {
      param.exponentialRampToValueAtTime(value, start + time);
    } else {
      param.linearRampToValueAtTime(value, start + time);
    }
    previous = value;
  }
}

function noiseBuffer(ctx: AudioContext, color: NoiseColor, channels = 1): AudioBuffer {
  const length = ctx.sampleRate * 4;
  const overlap = Math.round(ctx.sampleRate * 0.08);
  const buffer = ctx.createBuffer(channels, length, ctx.sampleRate);
  for (let channel = 0; channel < channels; channel++) {
    const samples = new Float32Array(length + overlap);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let brown = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1;
      if (color === 'pink') {
        // Paul Kellet's pink noise filter, with independent state per channel.
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        samples[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else if (color === 'brown') {
        brown = (brown + white * 0.02) / 1.02;
        samples[i] = brown * 3.5;
      } else {
        samples[i] = white;
      }
    }
    // Blend the extra samples after the loop end into its beginning.
    for (let i = 0; i < overlap; i++) {
      const blend = i / overlap;
      samples[i] = samples[length + i] * (1 - blend) + samples[i] * blend;
    }
    buffer.getChannelData(channel).set(samples.subarray(0, length));
  }
  return buffer;
}

function makeFilter(ctx: AudioContext, type: BiquadFilterType, frequency: number, q = 0): BiquadFilterNode {
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  return filter;
}

function makeGain(ctx: AudioContext, value: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.value = value;
  return gain;
}

function loop(ctx: AudioContext, buffer: AudioBuffer, output: AudioNode): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(output);
  source.start();
  return source;
}

function makeMotifBus(ctx: AudioContext, output: AudioNode): GainNode {
  const input = makeGain(ctx, 1);
  const delay = ctx.createDelay(0.4);
  delay.delayTime.value = 0.38;
  const lowpass = makeFilter(ctx, 'lowpass', 1400);
  const feedback = makeGain(ctx, 0.28);
  input.connect(output);
  input.connect(delay).connect(lowpass).connect(feedback);
  feedback.connect(delay);
  feedback.connect(output);
  return input;
}

interface AudioGraph {
  ctx: AudioContext;
  master: GainNode;
  scene: BiquadFilterNode;
  rain: GainNode;
  rumble: GainNode;
  friction: GainNode;
  frictionFilter: BiquadFilterNode;
  pink: AudioBuffer;
  white: AudioBuffer;
  motif: GainNode;
  ending: GainNode;
  endingMotif: GainNode;
}

export class AudioEngine implements AudioEngineLike {
  private graph?: AudioGraph;
  private act: SceneId = 1;
  private cutoff = profiles[1].cutoff;
  private frictionIntensity = 0;
  private breath?: Voice;
  private endingActive = false;
  private endingTimer?: number;
  private endingNote = 0;
  private bgmLoading = false;
  private bgmBuffer?: AudioBuffer;
  private bgmSource?: AudioBufferSourceNode;

  constructor(private muted = false) {}

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.graph) {
      const AudioContextClass = window.AudioContext ?? (
        window as Window & { webkitAudioContext?: typeof AudioContext }
      ).webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        this.graph = this.createGraph(new AudioContextClass());
      } catch {
        return;
      }
    }
    const graph = this.graph;
    const { ctx } = graph;
    if (ctx.state === 'running') {
      this.updateEndingPlayback(graph);
      return;
    }
    // Invoke resume in each gesture, since the browser may leave a prior wheel resume pending.
    void ctx.resume().catch(() => {});
  }

  setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    const graph = this.graph;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    const gain = graph.master.gain;
    hold(gain, now);
    const level = muted ? 0 : masterLevel;
    gain.setTargetAtTime(level, now, 0.04);
    // Finish at the exact target after the 150 ms mute transition.
    gain.setValueAtTime(level, now + 0.15);
  }

  isMuted(): boolean {
    return this.muted;
  }

  setActProfile(act: SceneId): void {
    this.act = act;
    this.setEndingActive(false);
    const profile = profiles[act];
    this.setFrictionIntensity(0);
    this.setUnderwaterCutoff(profile.cutoff, 0.35);
    const graph = this.graph;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    hold(graph.rain.gain, now);
    hold(graph.rumble.gain, now);
    graph.rain.gain.setTargetAtTime(profile.rain, now, 0.2);
    graph.rumble.gain.setTargetAtTime(profile.rumble, now, 0.2);
    this.releaseBreath(now);
  }

  setUnderwaterCutoff(hz: number, rampSeconds = 0.25): void {
    this.cutoff = clamp(hz, 20, 18000);
    const graph = this.graph;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    const frequency = graph.scene.frequency;
    const cutoff = Math.min(this.cutoff, graph.ctx.sampleRate / 2);
    hold(frequency, now);
    if (rampSeconds > 0 && Number.isFinite(rampSeconds)) {
      frequency.exponentialRampToValueAtTime(cutoff, now + rampSeconds);
    } else {
      frequency.setValueAtTime(cutoff, now);
    }
  }

  setFrictionIntensity(intensity01: number): void {
    const intensity = clamp(intensity01, 0, 1);
    if (this.frictionIntensity === intensity) return;
    this.frictionIntensity = intensity;
    const graph = this.graph;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    const gain = graph.friction.gain;
    const frequency = graph.frictionFilter.frequency;
    hold(gain, now);
    hold(frequency, now);
    gain.setTargetAtTime(intensity * 0.16, now, 0.035);
    frequency.setTargetAtTime(1400 + intensity * 1800, now, 0.04);
  }

  setEndingActive(active: boolean): void {
    if (this.endingActive === active) return;
    this.endingActive = active;
    if (active) this.endingNote = 0;
    else this.clearEndingTimer();
    const graph = this.graph;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    hold(graph.ending.gain, now);
    graph.ending.gain.linearRampToValueAtTime(active ? 1 : 0, now + 0.1);
    if (active) {
      this.updateEndingPlayback(graph);
    } else if (this.bgmSource) {
      this.bgmSource.stop(now + 0.1);
      this.bgmSource = undefined;
    }
  }

  trigger(sfx: SfxName, param?: number): void {
    const graph = this.graph;
    if (!graph || graph.ctx.state !== 'running') return;
    const { ctx, scene, motif } = graph;
    const now = ctx.currentTime;
    switch (sfx) {
      case 'inkDrop':
        this.tone(ctx, scene, now, 0.11, 'sine', [[0, 360], [0.11, 780]], [[0, 0.22], [0.11, 0.001]]);
        break;
      case 'buttonCrack':
        this.noise(graph, now, 0.018, 'white', 'highpass', 0, [[0, 2400]], [[0, 0], [0.002, 0.28], [0.018, 0.001]]);
        this.tone(ctx, scene, now, 0.06, 'triangle', [[0, 190], [0.06, 95]], [[0, 0], [0.003, 0.15], [0.06, 0.001]]);
        break;
      case 'cardTear':
        this.noise(graph, now, 0.12, 'white', 'bandpass', 2.2, [[0, 1900], [0.12, 4200]], [[0, 0], [0.008, 0.32], [0.12, 0.001]]);
        this.tone(ctx, scene, now, 0.07, 'sine', [[0, 95]], [[0, 0], [0.003, 0.13], [0.07, 0.001]]);
        break;
      case 'stampThud':
        this.tone(ctx, scene, now, 0.14, 'sine', [[0, 110], [0.14, 42]], [[0, 0], [0.004, 0.28], [0.14, 0.001]]);
        this.noise(graph, now, 0.08, 'white', 'lowpass', 0, [[0, 320]], [[0, 0], [0.005, 0.28], [0.08, 0.001]]);
        break;
      case 'shaftWhoosh': {
        const level = 0.07 * clamp(param ?? 1, 0, 1);
        if (level === 0) break;
        this.noise(graph, now, 0.38, 'pink', 'bandpass', 1, [[0, 260], [0.16, 820], [0.38, 180]], [[0, 0], [0.14, level], [0.38, Math.min(0.001, level)]]);
        break;
      }
      case 'breathInhale':
        this.releaseBreath(now);
        this.breath = this.noise(graph, now, 2.15, 'pink', 'bandpass', 1.2, [[0, 220], [2.1, 640]], [[0, 0], [2.1, 0.12], [2.15, 0.001]]);
        break;
      case 'breathExhale':
        this.releaseBreath(now);
        this.breath = this.noise(graph, now, 1.6, 'pink', 'bandpass', 0.9, [[0, 560], [1.6, 180]], [[0, 0], [0.035, 0.11], [1.6, 0.001]]);
        break;
      case 'metroChime':
        this.chime(ctx, scene, now, 880, 0.24);
        this.chime(ctx, scene, now + 0.24, 659.25, 0.65);
        break;
      case 'doorSlide':
        this.noise(graph, now, 0.65, 'white', 'lowpass', 0, [[0, 420]], [[0, 0], [0.12, 0.32], [0.65, 0.001]]);
        this.tone(ctx, scene, now, 0.65, 'sine', [[0, 140], [0.65, 80]], [[0, 0], [0.08, 0.045], [0.65, 0.001]]);
        break;
      case 'ticketStamp':
        this.tone(ctx, scene, now, 0.15, 'sine', [[0, 95], [0.15, 36]], [[0, 0], [0.005, 0.31], [0.15, 0.001]]);
        this.noise(graph, now, 0.09, 'white', 'bandpass', 1.5, [[0, 1800]], [[0, 0], [0.006, 0.18], [0.09, 0.001]]);
        break;
      case 'pentatonicNote':
        this.playNote(ctx, motif, Math.round(clamp(param ?? 0, 0, pentatonic.length - 1)), 0.16);
        break;
    }
  }

  private createGraph(ctx: AudioContext): AudioGraph {
    const profile = profiles[this.act];
    const scene = makeFilter(ctx, 'lowpass', Math.min(this.cutoff, ctx.sampleRate / 2), 1.4);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.25;
    const master = makeGain(ctx, this.muted ? 0 : masterLevel);
    scene.connect(compressor).connect(master).connect(ctx.destination);

    const white = noiseBuffer(ctx, 'white');
    const pink = noiseBuffer(ctx, 'pink', 2);
    const rain = makeGain(ctx, profile.rain);
    const rainBand = makeFilter(ctx, 'bandpass', 2100, 0.65);
    const rainShelf = makeFilter(ctx, 'highshelf', 5500);
    rainShelf.gain.value = -4;
    rainBand.connect(rainShelf).connect(rain).connect(scene);
    loop(ctx, pink, rainBand);

    const rumble = makeGain(ctx, profile.rumble);
    const rumbleCutoff = makeFilter(ctx, 'lowpass', 115, 1.1);
    const tremolo = makeGain(ctx, 1);
    const lfo = ctx.createOscillator();
    const lfoDepth = makeGain(ctx, 0.16);
    lfo.frequency.value = 0.85;
    lfo.connect(lfoDepth).connect(tremolo.gain);
    rumbleCutoff.connect(tremolo).connect(rumble).connect(scene);
    loop(ctx, noiseBuffer(ctx, 'brown'), rumbleCutoff);
    lfo.start();

    const friction = makeGain(ctx, this.frictionIntensity * 0.16);
    const frictionFilter = makeFilter(ctx, 'bandpass', 1400 + this.frictionIntensity * 1800, 1.8);
    frictionFilter.connect(friction).connect(scene);
    loop(ctx, white, frictionFilter);

    const ending = makeGain(ctx, this.endingActive ? 1 : 0);
    ending.connect(compressor);
    const graph: AudioGraph = {
      ctx, master, scene, rain, rumble, friction, frictionFilter, pink, white, ending,
      motif: makeMotifBus(ctx, compressor),
      endingMotif: makeMotifBus(ctx, ending),
    };
    ctx.addEventListener('statechange', () => {
      if (ctx.state === 'running') this.updateEndingPlayback(graph);
      else this.clearEndingTimer();
    });
    return graph;
  }

  private tone(ctx: AudioContext, output: AudioNode, start: number, duration: number,
    type: OscillatorType, frequencies: readonly Point[], levels: readonly Point[]): void {
    const source = ctx.createOscillator();
    source.type = type;
    automate(source.frequency, start, frequencies);
    this.playVoice(ctx, source, output, start, duration, levels);
  }

  private noise(graph: AudioGraph, start: number, duration: number, color: 'pink' | 'white',
    type: BiquadFilterType, q: number, frequencies: readonly Point[], levels: readonly Point[]): Voice {
    const { ctx, scene } = graph;
    const source = ctx.createBufferSource();
    source.buffer = graph[color];
    const filter = makeFilter(ctx, type, frequencies[0][1], q);
    automate(filter.frequency, start, frequencies);
    filter.connect(scene);
    source.addEventListener('ended', () => filter.disconnect(), { once: true });
    const offset = Math.random() * (source.buffer.duration - duration);
    return this.playVoice(ctx, source, filter, start, duration, levels, offset);
  }

  private playVoice(ctx: AudioContext, source: AudioScheduledSourceNode, output: AudioNode, start: number,
    duration: number, levels: readonly Point[], offset?: number): Voice {
    const gain = makeGain(ctx, 0);
    source.connect(gain).connect(output);
    automate(gain.gain, start, levels);
    const voice = { source, gain: gain.gain };
    source.addEventListener('ended', () => {
      source.disconnect();
      gain.disconnect();
      if (this.breath === voice) this.breath = undefined;
    }, { once: true });
    if (offset === undefined) source.start(start);
    else (source as AudioBufferSourceNode).start(start, offset);
    source.stop(start + duration);
    return voice;
  }

  private releaseBreath(now: number): void {
    if (!this.breath) return;
    const { gain, source } = this.breath;
    this.breath = undefined;
    hold(gain, now);
    gain.linearRampToValueAtTime(0, now + 0.08);
    source.stop(now + 0.08);
  }

  private chime(ctx: AudioContext, output: AudioNode, start: number, frequency: number, duration: number): void {
    this.tone(ctx, output, start, duration, 'sine', [[0, frequency]], [[0, 0], [0.01, 0.18], [duration, 0.001]]);
    this.tone(ctx, output, start, duration, 'triangle', [[0, frequency * 2]], [[0, 0], [0.01, 0.18 * 0.22], [duration, 0.00022]]);
  }

  private playNote(ctx: AudioContext, output: AudioNode, index: number, level: number): void {
    const now = ctx.currentTime;
    const frequency = pentatonic[index];
    this.tone(ctx, output, now, 2.415, 'sine', [[0, frequency]], [[0, 0], [0.015, level], [2.415, 0.001]]);
    this.tone(ctx, output, now, 0.45, 'triangle', [[0, frequency * 2]], [[0, 0], [0.015, level * 0.14], [0.45, 0.0001]]);
  }

  private updateEndingPlayback(graph: AudioGraph): void {
    const { ctx, ending } = graph;
    if (!this.endingActive || ctx.state !== 'running') return;
    if (this.bgmBuffer) {
      this.clearEndingTimer();
      if (!this.bgmSource) {
        const gain = makeGain(ctx, 0);
        gain.connect(ending);
        gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.5);
        const source = loop(ctx, this.bgmBuffer, gain);
        source.addEventListener('ended', () => {
          source.disconnect();
          gain.disconnect();
        }, { once: true });
        this.bgmSource = source;
      }
      return;
    }
    if (optionalBgm && !this.bgmLoading) {
      this.bgmLoading = true;
      void fetch(optionalBgm).then(async (response) => {
        if (!response.ok) return;
        this.bgmBuffer = await ctx.decodeAudioData(await response.arrayBuffer());
        this.updateEndingPlayback(graph);
      }).catch(() => {});
    }
    if (this.endingTimer !== undefined) return;
    this.endingTimer = window.setTimeout(() => {
      this.endingTimer = undefined;
      if (!this.endingActive || ctx.state !== 'running') return;
      if (!this.muted) {
        this.playNote(ctx, graph.endingMotif, this.endingNote, 0.075);
        const step = Math.random() < 0.78 ? 1 : 2;
        const next = this.endingNote + (Math.random() < 0.5 ? -step : step);
        const last = pentatonic.length - 1;
        this.endingNote = next < 0 ? -next : next > last ? 2 * last - next : next;
      }
      this.updateEndingPlayback(graph);
    }, 1600 + Math.random() * 1300);
  }

  private clearEndingTimer(): void {
    if (this.endingTimer === undefined) return;
    window.clearTimeout(this.endingTimer);
    this.endingTimer = undefined;
  }
}
