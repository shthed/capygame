import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AudioService, DEFAULT_AUDIO_MIXER_SETTINGS } from './AudioService';
import { NativeBridge } from '../../services/NativeBridge';

class MockAudioParam {
  public value = 0;
  public calls: Array<{ fn: string; args: unknown[] }> = [];
  setValueAtTime(v: number, t: number) {
    this.value = v;
    this.calls.push({ fn: 'setValueAtTime', args: [v, t] });
  }
  setTargetAtTime(v: number, t: number, tc: number) {
    this.value = v;
    this.calls.push({ fn: 'setTargetAtTime', args: [v, t, tc] });
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.value = v;
    this.calls.push({ fn: 'linearRampToValueAtTime', args: [v, t] });
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.value = v;
    this.calls.push({ fn: 'exponentialRampToValueAtTime', args: [v, t] });
  }
  cancelScheduledValues(t: number) {
    this.calls.push({ fn: 'cancelScheduledValues', args: [t] });
  }
}

class MockAudioNode {
  public connectedTo: unknown[] = [];
  connect(dest: unknown) {
    this.connectedTo.push(dest);
    return dest;
  }
  disconnect() {}
}

class MockGainNode extends MockAudioNode {
  public gain = new MockAudioParam();
}

class MockBiquadFilterNode extends MockAudioNode {
  public type = 'lowpass';
  public frequency = new MockAudioParam();
  public Q = new MockAudioParam();
  public gain = new MockAudioParam();
}

class MockDynamicsCompressorNode extends MockAudioNode {
  public threshold = new MockAudioParam();
  public knee = new MockAudioParam();
  public ratio = new MockAudioParam();
  public attack = new MockAudioParam();
  public release = new MockAudioParam();
}

class MockDelayNode extends MockAudioNode {
  public delayTime = new MockAudioParam();
}

class MockOscillatorNode extends MockAudioNode {
  public type = 'sine';
  public frequency = new MockAudioParam();
  public detune = new MockAudioParam();
  public started = false;
  public stopped = false;
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
}

class MockBufferSourceNode extends MockAudioNode {
  public buffer: unknown = null;
  public loop = false;
  public playbackRate = new MockAudioParam();
  public started = false;
  public stopped = false;
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
}

class MockAudioContext {
  public state: 'suspended' | 'running' | 'closed' = 'running';
  public currentTime = 1.0;
  public sampleRate = 44100;
  public destination = new MockAudioNode();
  public gains: MockGainNode[] = [];
  public oscillators: MockOscillatorNode[] = [];
  public bufferSources: MockBufferSourceNode[] = [];
  public suspendCalls = 0;
  public resumeCalls = 0;
  public closeCalls = 0;

  createGain() {
    const node = new MockGainNode();
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    return new MockBiquadFilterNode();
  }
  createDynamicsCompressor() {
    return new MockDynamicsCompressorNode();
  }
  createDelay() {
    return new MockDelayNode();
  }
  createOscillator() {
    const osc = new MockOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }
  createBufferSource() {
    const src = new MockBufferSourceNode();
    this.bufferSources.push(src);
    return src;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: () => data,
    };
  }
  async suspend() {
    this.suspendCalls++;
    this.state = 'suspended';
  }
  async resume() {
    this.resumeCalls++;
    this.state = 'running';
  }
  async close() {
    this.closeCalls++;
    this.state = 'closed';
  }
}

describe('AudioService — 3-bus Web Audio mixer, gesture unlock, voice synthesis, pause/resume & mute', () => {
  it('initializes 3-bus master routing, routes SFX/UI/Capytorio voices, enforces mute & pause/resume, and disposes cleanly', () => {
    const origWindow = (globalThis as any).window;
    const origDocument = (globalThis as any).document;
    const docListeners = new Map<string, Array<() => void>>();
    const createdContexts: MockAudioContext[] = [];
    let visibilityState: 'visible' | 'hidden' = 'visible';

    try {
      (globalThis as any).document = {
        get visibilityState() {
          return visibilityState;
        },
        addEventListener(type: string, fn: () => void) {
          const list = docListeners.get(type) ?? [];
          list.push(fn);
          docListeners.set(type, list);
        },
        removeEventListener(type: string, fn: () => void) {
          const list = docListeners.get(type);
          if (!list) return;
          const idx = list.indexOf(fn);
          if (idx >= 0) list.splice(idx, 1);
        },
      };

      (globalThis as any).window = {
        AudioContext: class extends MockAudioContext {
          constructor() {
            super();
            createdContexts.push(this);
          }
        },
        // Execute idle callback immediately so context initializes deterministically during test
        requestIdleCallback: (cb: () => void) => {
          cb();
          return 1;
        },
        cancelIdleCallback: () => {},
        setTimeout: (cb: () => void, ms: number) => {
          const id = setTimeout(cb, ms);
          id.unref?.();
          return id;
        },
        clearTimeout: (id: ReturnType<typeof setTimeout>) => {
          clearTimeout(id);
        },
        speechSynthesis: { cancel: () => {} },
      };

      AudioService.dispose();
      AudioService.setMuted(false);
      AudioService.applyMixerSettings({ ...DEFAULT_AUDIO_MIXER_SETTINGS });

      // First sound call triggers AudioContext creation and synthesizes a voice
      AudioService.playUiClick('tap');
      assert.equal(createdContexts.length, 1, 'AudioContext should be created lazily on first voice');
      const ctx = createdContexts[0];
      assert.ok(ctx.gains.length >= 4, 'Must build master, music, sfx, and ui gain buses');

      const oscBefore = ctx.oscillators.length;
      AudioService.playCoin();
      AudioService.playComboChime(4);
      AudioService.playCapytorioPlace('belt', false);
      AudioService.playCapytorioSpeakerNote('chime', 60, 0.7);
      assert.ok(ctx.oscillators.length > oscBefore, 'Active voices must schedule Web Audio oscillators');

      // Mixer updates clamp safely and sync bus gains smoothly
      const applied = AudioService.applyMixerSettings({
        masterVolume: 0.5,
        musicVolume: 0.25,
        sfxVolume: 0.8,
        uiSoundsEnabled: false,
      });
      assert.equal(applied.masterVolume, 0.5);
      assert.equal(applied.uiSoundsEnabled, false);

      // Muting suppresses new voices and zeroes master gain
      AudioService.setMuted(true);
      assert.equal(AudioService.getMuted(), true);
      const oscWhileMuted = ctx.oscillators.length;
      AudioService.playJump();
      assert.equal(ctx.oscillators.length, oscWhileMuted, 'Muted AudioService must not create new oscillators');

      // Pause/resume suspends & resumes the AudioContext cleanly
      AudioService.setMuted(false);
      AudioService.suspendForPause();
      assert.equal(ctx.suspendCalls, 1);
      assert.equal(ctx.state, 'suspended');
      AudioService.resumeFromPause();
      assert.equal(ctx.resumeCalls, 1);
      assert.equal(ctx.state, 'running');

      // Visibility hidden suspends; visible resumes
      visibilityState = 'hidden';
      for (const fn of docListeners.get('visibilitychange') ?? []) fn();
      assert.equal(ctx.state, 'suspended');
      visibilityState = 'visible';
      for (const fn of docListeners.get('visibilitychange') ?? []) fn();
      assert.equal(ctx.state, 'running');

      // Ambient mode switch updates cleanly
      AudioService.setAmbientMode('capytorio');
      assert.equal(AudioService.getAmbientMode(), 'capytorio');

      AudioService.dispose();
      assert.equal(ctx.closeCalls, 1, 'dispose() must close AudioContext cleanly');
      assert.equal((docListeners.get('visibilitychange') ?? []).length, 0);
    } finally {
      AudioService.dispose();
      AudioService.setMuted(false);
      AudioService.applyMixerSettings({ ...DEFAULT_AUDIO_MIXER_SETTINGS });
      if (origWindow === undefined) delete (globalThis as any).window;
      else (globalThis as any).window = origWindow;
      if (origDocument === undefined) delete (globalThis as any).document;
      else (globalThis as any).document = origDocument;
    }
  });
});

describe('NativeBridge — Hardware Back sentinel, modal dismissal, and haptics', () => {
  it('pushes/pops history sentinel for top-level modals, intercepts popstate Back, and guards haptics', () => {
    const origWindow = (globalThis as any).window;
    const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    const historyStack: Array<Record<string, unknown>> = [{}];
    let backCalls = 0;
    const vibrateCalls: unknown[] = [];

    try {
      const mockWin: any = {
        location: { href: 'https://capyboop.com/#factory', hash: '#factory' },
        history: {
          get state() {
            return historyStack[historyStack.length - 1];
          },
          pushState(state: Record<string, unknown>) {
            historyStack.push(state);
          },
          back() {
            backCalls++;
            if (historyStack.length > 1) historyStack.pop();
          },
        },
      };
      mockWin.top = mockWin; // top-level window (not embedded iframe)
      mockWin.self = mockWin;
      (globalThis as any).window = mockWin;
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        writable: true,
        value: {
          vibrate: (pattern: unknown) => {
            vibrateCalls.push(pattern);
            return true;
          },
        },
      });

      NativeBridge.resetForTest();
      assert.equal(NativeBridge.hasActiveBackSentinel(), false);

      // 1. Opening a modal pushes a single history sentinel; hardware Back closes it via popstate
      let closeCalls = 0;
      NativeBridge.setBackModalOpen(true, () => {
        closeCalls++;
      });
      assert.equal(NativeBridge.hasActiveBackSentinel(), true);
      assert.equal(historyStack.length, 2);

      NativeBridge.dispatchPopStateForTest();
      assert.equal(closeCalls, 1);
      assert.equal(NativeBridge.hasActiveBackSentinel(), false);

      // 2. Programmatic dismissOpenModal pops sentinel silently and marks silent hashchange guard
      let closeCalls2 = 0;
      NativeBridge.setBackModalOpen(true, () => {
        closeCalls2++;
      });
      assert.equal(NativeBridge.dismissOpenModal(), true);
      assert.equal(closeCalls2, 1);
      assert.equal(backCalls, 1);
      assert.equal(NativeBridge.consumeSilentSentinelHashchange(), true);
      assert.equal(NativeBridge.consumeSilentSentinelHashchange(), false);
      assert.equal(NativeBridge.dismissOpenModal(), false);

      // 3. Haptics fire exact patterns for all 4 types and respect enabled=false
      NativeBridge.haptic('tick', true);
      NativeBridge.haptic('success', true);
      NativeBridge.haptic('warning', true);
      NativeBridge.haptic('error', true);
      NativeBridge.haptic('error', false);
      assert.deepEqual(vibrateCalls, [8, [15, 40, 25], 20, [30, 50, 30]]);

      // 4. Embedded iframe suppresses history sentinel so host frame history is never mutated
      NativeBridge.resetForTest();
      mockWin.top = {}; // top !== window -> embedded iframe
      const lenBeforeIframe = historyStack.length;
      NativeBridge.setBackModalOpen(true, () => {});
      assert.equal(NativeBridge.hasActiveBackSentinel(), false);
      assert.equal(historyStack.length, lenBeforeIframe);
    } finally {
      NativeBridge.resetForTest();
      if (origWindow === undefined) delete (globalThis as any).window;
      else (globalThis as any).window = origWindow;
      if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
      else delete (globalThis as any).navigator;
    }
  });
});
