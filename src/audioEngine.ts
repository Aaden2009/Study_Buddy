/**
 * Procedural Sound Engine using Web Audio API
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private nodes: Map<string, { gain: GainNode; source: AudioNode | null }> = new Map();
  private analyser: AnalyserNode | null = null;
  private pending: Set<string> = new Set();

  constructor() {
    this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.connect(this.ctx.destination);
  }

  private createNoise(type: 'white' | 'pink' | 'brown'): AudioBuffer {
    const bufferSize = 2 * this.ctx!.sampleRate;
    const buffer = this.ctx!.createBuffer(1, bufferSize, this.ctx!.sampleRate);
    const output = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
    } else if (type === 'pink') {
      let b0, b1, b2, b3, b4, b5, b6;
      b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        output[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        output[i] *= 0.11; // (roughly) compensate for gain
        b6 = white * 0.115926;
      }
    } else {
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + (0.02 * white)) / 1.02;
        lastOut = output[i];
        output[i] *= 3.5; // (roughly) compensate for gain
      }
    }
    return buffer;
  }

  public async play(id: string, type: string, volume: number) {
    if (!this.ctx) return;
    this.pending.add(id);

    if (this.ctx.state === 'suspended') await this.ctx.resume();

    if (this.nodes.has(id)) {
      this.nodes.get(id)!.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.1);
      return;
    }

    const urls: Record<string, string> = {
      rain: '/sounds/rain.mp3',
      wind: '/sounds/wind.mp3',
      ocean: '/sounds/ocean.mp3',
      forest: '/sounds/forest.mp3',
      fireplace: '/sounds/fireplace.mp3',
      cafe: '/sounds/cafe.mp3',
      thunder: '/sounds/thunder.mp3',
      typing: '/sounds/typing.mp3',
      white: '/sounds/white noise.mp3',
      brown: '/sounds/brown noise.mp3',
    };

    const url = urls[type];
    if (url) {
      const success = await this.playUrl(id, url, volume);
      if (!success && this.pending.has(id)) {
        this.playProcedural(id, type, volume);
      }
    } else if (this.pending.has(id)) {
      this.playProcedural(id, type, volume);
    }
  }

  private playProcedural(id: string, type: string, volume: number) {
    if (!this.ctx || !this.pending.has(id)) return;
    
    // Map types to noise types for variety even in fallback
    let noiseType: 'white' | 'pink' | 'brown' = 'white';
    if (['rain', 'ocean', 'wind'].includes(type)) noiseType = 'pink';
    if (['brown', 'fireplace', 'thunder'].includes(type)) noiseType = 'brown';
    if (['white', 'typing', 'cafe'].includes(type)) noiseType = 'white';

    const buffer = this.createNoise(noiseType);
    
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    gain.connect(this.analyser!);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();

    this.nodes.set(id, { gain, source });
  }

  public async playUrl(id: string, url: string, volume: number): Promise<boolean> {
    if (!this.ctx) return false;
    this.pending.add(id);
    if (this.ctx.state === 'suspended') await this.ctx.resume();

    if (this.nodes.has(id)) {
      this.nodes.get(id)!.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.1);
      return true;
    }

    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Network response was not ok');
      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength === 0) {
        console.warn(`Audio file at ${url} is empty. Please upload a valid audio file.`);
        return false;
      }
      
      // Before decoding, check if still pending
      if (!this.pending.has(id)) return false;
      
      const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);

      // Final check before starting
      if (!this.pending.has(id)) return false;

      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      gain.connect(this.analyser!);

      const source = this.ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.loop = true;
      source.connect(gain);
      source.start();

      this.nodes.set(id, { gain, source });
      return true;
    } catch (error) {
      console.error('Error playing audio URL:', error);
      return false;
    }
  }

  public setVolume(id: string, volume: number) {
    const node = this.nodes.get(id);
    if (node && this.ctx) {
      node.gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.1);
    }
  }

  public stop(id: string) {
    this.pending.delete(id);
    const node = this.nodes.get(id);
    if (node) {
      this.nodes.delete(id);
      if (this.ctx) {
        // Clear value to gain
        node.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        setTimeout(() => {
          try {
            if (node.source && (node.source as any).stop) {
              (node.source as any).stop();
            }
            node.gain.disconnect();
          } catch (e) {}
        }, 100);
      }
    }
  }

  public stopAll() {
    this.pending.clear();
    this.nodes.forEach((node) => {
      if (this.ctx) {
        node.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        setTimeout(() => {
          try {
            if (node.source && (node.source as any).stop) {
              (node.source as any).stop();
            }
            node.gain.disconnect();
          } catch (e) {}
        }, 100);
      }
    });
    this.nodes.clear();
  }

  public getAnalyser() {
    return this.analyser;
  }

  public playChime() {
    if (!this.ctx) return;
    const freqs = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.frequency.value = f;
      g.gain.setValueAtTime(0, this.ctx!.currentTime + i * 0.1);
      g.gain.linearRampToValueAtTime(0.2, this.ctx!.currentTime + i * 0.1 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.01, this.ctx!.currentTime + i * 0.1 + 0.4);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(this.ctx!.currentTime + i * 0.1);
      osc.stop(this.ctx!.currentTime + i * 0.1 + 0.5);
    });
  }
}
