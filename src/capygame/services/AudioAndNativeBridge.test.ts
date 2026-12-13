import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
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
      AudioService.setMuted(false);
      AudioService.applyMixerSettings({ ...DEFAULT_AUDIO_MIXER_SETTINGS });
      AudioService.dispose();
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

test('AudioService Bio Soundscape: cooldown anti-spam, gainScale suppression, muted/paused guards, bee hum ramp-down, and dispose cleanup', () => {
  const origWindow = (globalThis as any).window;
  const origDocument = (globalThis as any).document;
  const createdContexts: MockAudioContext[] = [];

  try {
    AudioService.dispose();
    AudioService.setMuted(false);
    AudioService.applyMixerSettings({ ...DEFAULT_AUDIO_MIXER_SETTINGS });

    (globalThis as any).document = {
      visibilityState: 'visible',
      addEventListener() {},
      removeEventListener() {},
    };
    (globalThis as any).window = {
      AudioContext: class extends MockAudioContext {
        constructor() {
          super();
          createdContexts.push(this);
        }
      },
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

    // 1) gainScale <= 0.02 and non-finite inputs suppress playback before even creating AudioContext
    AudioService.playBioBeeCompleteChime(0.02);
    AudioService.playBioFrogSlurp(0.0);
    AudioService.playBioDogHappyBark(Number.NaN);
    AudioService.playBioLeashClick(-0.5);
    AudioService.playBioDogOrangeCrunch(0.01);
    AudioService.playBioDogSleepyYawn(Number.POSITIVE_INFINITY);
    AudioService.playBioMyceliumChime(0.015);
    assert.equal(createdContexts.length, 0, 'Suppressed gainScale <= 0.02 Bio SFX must not initialize AudioContext');

    // 2) First valid Bio SFX initializes AudioContext and schedules voices for all 7 Bio SFX methods
    AudioService.playBioBeeCompleteChime(1.0);
    assert.equal(createdContexts.length, 1);
    const ctx = createdContexts[0];
    const oscAfterBee = ctx.oscillators.length;
    assert.equal(oscAfterBee, 2, 'playBioBeeCompleteChime schedules 2 warm chime oscillators');

    // Immediate repeat within 140 ms cooldown must be gated (zero new oscillators)
    AudioService.playBioBeeCompleteChime(1.0);
    assert.equal(ctx.oscillators.length, oscAfterBee, 'Cooldown gate suppresses back-to-back bee chimes');

    // Verify the remaining 6 Bio SFX each schedule genuine Web Audio nodes + honor immediate cooldowns
    const beforeFrog = ctx.oscillators.length;
    AudioService.playBioFrogSlurp(0.8);
    assert.equal(ctx.oscillators.length, beforeFrog + 1, 'playBioFrogSlurp schedules pitch-sweep oscillator');
    AudioService.playBioFrogSlurp(0.8);
    assert.equal(ctx.oscillators.length, beforeFrog + 1, 'playBioFrogSlurp enforces 260 ms cooldown');

    const beforeBark = ctx.oscillators.length;
    AudioService.playBioDogHappyBark(0.9);
    assert.equal(ctx.oscillators.length, beforeBark + 2, 'playBioDogHappyBark schedules double bark oscillators');
    AudioService.playBioDogHappyBark(0.9);
    assert.equal(ctx.oscillators.length, beforeBark + 2, 'playBioDogHappyBark enforces 220 ms cooldown');

    const beforeLeashOsc = ctx.oscillators.length;
    const beforeLeashNoise = ctx.bufferSources.length;
    AudioService.playBioLeashClick(1.0);
    assert.equal(ctx.oscillators.length, beforeLeashOsc + 1, 'playBioLeashClick schedules brass ring oscillator');
    assert.equal(ctx.bufferSources.length, beforeLeashNoise + 1, 'playBioLeashClick schedules crisp noise click');
    AudioService.playBioLeashClick(1.0);
    assert.equal(ctx.oscillators.length, beforeLeashOsc + 1, 'playBioLeashClick enforces 90 ms cooldown');

    const beforeCrunchOsc = ctx.oscillators.length;
    const beforeCrunchNoise = ctx.bufferSources.length;
    AudioService.playBioDogOrangeCrunch(0.75);
    assert.equal(ctx.oscillators.length, beforeCrunchOsc + 1, 'playBioDogOrangeCrunch schedules juicy pop');
    assert.equal(ctx.bufferSources.length, beforeCrunchNoise + 1, 'playBioDogOrangeCrunch schedules crunch noise');
    AudioService.playBioDogOrangeCrunch(0.75);
    assert.equal(ctx.oscillators.length, beforeCrunchOsc + 1, 'playBioDogOrangeCrunch enforces 180 ms cooldown');

    const beforeYawn = ctx.oscillators.length;
    AudioService.playBioDogSleepyYawn(0.7);
    assert.equal(ctx.oscillators.length, beforeYawn + 1, 'playBioDogSleepyYawn schedules descending sine sigh');
    AudioService.playBioDogSleepyYawn(0.7);
    assert.equal(ctx.oscillators.length, beforeYawn + 1, 'playBioDogSleepyYawn enforces 650 ms cooldown');

    const beforeMyc = ctx.oscillators.length;
    AudioService.playBioMyceliumChime(0.85);
    assert.equal(ctx.oscillators.length, beforeMyc + 3, 'playBioMyceliumChime schedules 3-partial pentatonic shimmer');
    AudioService.playBioMyceliumChime(0.85);
    assert.equal(ctx.oscillators.length, beforeMyc + 3, 'playBioMyceliumChime enforces 140 ms cooldown');

    // 3) updateCapytorioBioBeeHum lazily creates 2 oscillators, allocates 0 nodes in steady state, ramps to 0 when idle/Classic, and stops cleanly on pause & dispose
    const oscBeforeHum = ctx.oscillators.length;
    AudioService.updateCapytorioBioBeeHum(4, true, true);
    assert.equal(ctx.oscillators.length, oscBeforeHum + 2, 'updateCapytorioBioBeeHum lazily creates 2 drone oscillators');
    const humOscA = ctx.oscillators[oscBeforeHum];
    const humOscB = ctx.oscillators[oscBeforeHum + 1];
    assert.equal(humOscA.started, true);
    assert.equal(humOscB.started, true);

    // Steady-state updates must not create any new oscillators or gain nodes
    const gainsAfterCreate = ctx.gains.length;
    const oscAfterCreate = ctx.oscillators.length;
    AudioService.updateCapytorioBioBeeHum(8, true, true);
    AudioService.updateCapytorioBioBeeHum(12, true, true);
    assert.equal(ctx.oscillators.length, oscAfterCreate, 'Steady-state bee hum updates allocate zero oscillators');
    assert.equal(ctx.gains.length, gainsAfterCreate, 'Steady-state bee hum updates allocate zero gain nodes');

    const humGainNode = ctx.gains[gainsAfterCreate - 1];
    assert.ok(humGainNode.gain.value > 0, 'Active Bio bee hum sets positive target gain');

    // Switching to Classic mode ramps bee hum gain smoothly to 0
    AudioService.updateCapytorioBioBeeHum(8, false, true);
    assert.equal(humGainNode.gain.value, 0, 'Classic theme ramps Bio bee hum target gain to 0');

    // Reactivating ramps back up, then leaving capytorio ambient mode ramps back to 0
    AudioService.setAmbientMode('capytorio');
    AudioService.updateCapytorioBioBeeHum(5, true, true);
    assert.ok(humGainNode.gain.value > 0);
    AudioService.setAmbientMode('forest');
    assert.equal(humGainNode.gain.value, 0, 'Leaving capytorio ambient mode fades out Bio bee hum');

    // Paused state stops drone oscillators and suppresses Bio SFX
    AudioService.suspendForPause();
    assert.equal(humOscA.stopped, true, 'suspendForPause stops Bio bee hum oscillator A');
    assert.equal(humOscB.stopped, true, 'suspendForPause stops Bio bee hum oscillator B');

    const oscWhilePaused = ctx.oscillators.length;
    AudioService.playBioLeashClick(1.0);
    assert.equal(ctx.oscillators.length, oscWhilePaused, 'Paused AudioService suppresses Bio SFX');

    // Resume, recreate hum, then verify exiting Capytorio stops oscillators cleanly (NEW-1 / B-2)
    AudioService.resumeFromPause();
    AudioService.updateCapytorioBioBeeHum(3, true, true);
    const oscA2 = ctx.oscillators[ctx.oscillators.length - 2];
    const oscB2 = ctx.oscillators[ctx.oscillators.length - 1];
    assert.equal(oscA2.started, true);
    assert.equal(oscA2.stopped, false);

    AudioService.updateCapytorioBioBeeHum(0, false, false);
    assert.equal(oscA2.stopped, true, 'Exiting Capytorio stops Bio bee hum oscillator A');
    assert.equal(oscB2.stopped, true, 'Exiting Capytorio stops Bio bee hum oscillator B');

    // Recreate hum and verify updateCapytorioAmbient(..., false) also stops Bio bee hum as safeguard
    AudioService.updateCapytorioBioBeeHum(4, true, true);
    const oscA3 = ctx.oscillators[ctx.oscillators.length - 2];
    const oscB3 = ctx.oscillators[ctx.oscillators.length - 1];
    assert.equal(oscA3.started, true);
    AudioService.updateCapytorioAmbient(0, 0, false);
    assert.equal(oscA3.stopped, true, 'updateCapytorioAmbient(..., false) stops Bio bee hum oscillator A');
    assert.equal(oscB3.stopped, true, 'updateCapytorioAmbient(..., false) stops Bio bee hum oscillator B');

    // Recreate hum, then verify mute suppression and dispose() cleanup
    AudioService.updateCapytorioBioBeeHum(3, true, true);
    const oscA4 = ctx.oscillators[ctx.oscillators.length - 2];
    const oscB4 = ctx.oscillators[ctx.oscillators.length - 1];
    assert.equal(oscA4.started, true);

    AudioService.setMuted(true);
    const oscWhileMuted = ctx.oscillators.length;
    AudioService.playBioDogHappyBark(1.0);
    assert.equal(ctx.oscillators.length, oscWhileMuted, 'Muted AudioService suppresses Bio SFX');

    AudioService.dispose();
    assert.equal(oscA4.stopped, true, 'dispose() stops Bio bee hum oscillator A');
    assert.equal(oscB4.stopped, true, 'dispose() stops Bio bee hum oscillator B');
    assert.equal(ctx.closeCalls, 1);
  } finally {
    AudioService.setMuted(false);
    AudioService.applyMixerSettings({ ...DEFAULT_AUDIO_MIXER_SETTINGS });
    AudioService.dispose();
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
    if (origDocument === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = origDocument;
  }

  // Post-finally singleton cleanliness check: dispose() last leaves zero leaked ctx or musicTimer
  const svcPriv = AudioService as unknown as {
    ctx: unknown;
    isMusicPlaying: boolean;
    musicTimer: unknown;
  };
  assert.equal(svcPriv.ctx, null, 'AudioService singleton ctx must be null after finally cleanup');
  assert.equal(svcPriv.isMusicPlaying, false, 'AudioService singleton isMusicPlaying must be false after finally cleanup');
  assert.equal(svcPriv.musicTimer, null, 'AudioService singleton musicTimer must be null after finally cleanup');
});

test('AudioService startAmbientMusic() unrefs timer and dispose() clears musicTimer even after window is deleted', () => {
  const origWindow = (globalThis as any).window;
  const origDocument = (globalThis as any).document;
  let unrefCalls = 0;
  let clearedCount = 0;

  try {
    (globalThis as any).window = {
      AudioContext: MockAudioContext,
      setTimeout: (fn: () => void, ms?: number) => {
        const handle = setTimeout(fn, ms);
        const origUnref = handle.unref?.bind(handle);
        (handle as unknown as { unref: () => unknown }).unref = () => {
          unrefCalls++;
          return origUnref?.();
        };
        return handle;
      },
      clearTimeout: (id: unknown) => {
        clearedCount++;
        clearTimeout(id as ReturnType<typeof setTimeout>);
      },
    };
    (globalThis as any).document = {
      visibilityState: 'visible',
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    const svcPriv = AudioService as unknown as {
      ctx: unknown;
      isMusicPlaying: boolean;
      musicTimer: unknown;
    };

    AudioService.dispose();
    AudioService.setMuted(false);
    AudioService.startAmbientMusic();
    assert.equal(svcPriv.isMusicPlaying, true, 'startAmbientMusic() marks ambient music active');
    assert.notEqual(svcPriv.musicTimer, null, 'startAmbientMusic() schedules musicTimer');
    assert.ok(unrefCalls >= 1, 'startAmbientMusic() calls .unref?.() on scheduled musicTimer');

    // Simulate test teardown deleting globalThis.window BEFORE AudioService.dispose()
    delete (globalThis as any).window;
    AudioService.dispose();
    assert.equal(svcPriv.musicTimer, null, 'dispose() clears and nulls musicTimer even when window is undefined');
    assert.equal(svcPriv.isMusicPlaying, false, 'dispose() resets isMusicPlaying even when window is undefined');
    assert.equal(svcPriv.ctx, null, 'dispose() closes and nulls ctx even when window is undefined');
    assert.equal(clearedCount, 0, 'dispose() fell back to global clearTimeout when window was deleted');
  } finally {
    AudioService.setMuted(false);
    AudioService.applyMixerSettings({ ...DEFAULT_AUDIO_MIXER_SETTINGS });
    AudioService.dispose();
    if (origWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = origWindow;
    if (origDocument === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = origDocument;
  }

  const svcAfter = AudioService as unknown as {
    ctx: unknown;
    isMusicPlaying: boolean;
    musicTimer: unknown;
  };
  assert.equal(svcAfter.ctx, null, 'Post-finally ctx must remain null');
  assert.equal(svcAfter.isMusicPlaying, false, 'Post-finally isMusicPlaying must remain false');
  assert.equal(svcAfter.musicTimer, null, 'Post-finally musicTimer must remain null');
});


