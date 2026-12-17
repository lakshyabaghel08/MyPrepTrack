export type SoundscapeId = 'woodland' | 'fireside' | 'rainfall' | 'ocean' | 'lotr';

export const SOUNDSCAPE_LABELS: Record<SoundscapeId, { label: string; icon: string; desc: string }> = {
  woodland: { label: 'Woodland', icon: '🌲', desc: 'Forest canopy with birds, wind chimes & distant owls' },
  fireside: { label: 'Fireside', icon: '🔥', desc: 'Crackling hearth with gentle embers & night owls' },
  rainfall: { label: 'Rainfall', icon: '🌧️', desc: 'Steady rain shower with distant rolling thunder' },
  ocean: { label: 'Ocean', icon: '🌊', desc: 'Coastal waves with seagulls & distant dolphins' },
  lotr: { label: 'Shire Dusk', icon: '🧝', desc: 'Calm atmospheric Shire/LOTR ambient bed' },
};

interface SoundscapeConfig {
  ambience: string[];
  common?: string[];
  medium?: string[];
  rare?: string[];
  woosh?: string[];
  owl?: string[];
  thunder?: string[];
  events?: string[];
}

const SOUND_CONFIG: Record<SoundscapeId, SoundscapeConfig> = {
  woodland: {
    ambience: ['sounds/ambience/forest_01.mp3', 'sounds/ambience/forest_02.mp3'],
    common: [
      'sounds/woodland/robin.mp3',
      'sounds/woodland/sparrow.mp3',
      'sounds/woodland/cuckoo.mp3',
      'sounds/woodland/bird_flying.mp3',
      'sounds/woodland/wind_chime.mp3',
    ],
    medium: ['sounds/woodland/woodpecker.mp3', 'sounds/woodland/squirrel.mp3', 'sounds/woodland/gust_wind.mp3'],
    rare: ['sounds/woodland/owl_01.mp3', 'sounds/woodland/owl_02.mp3', 'sounds/woodland/owl_03.mp3'],
  },
  fireside: {
    ambience: ['sounds/ambience/fireplace_01.mp3', 'sounds/ambience/fireplace_02.mp3'],
    woosh: ['sounds/fire/fire_woosh_01.mp3', 'sounds/fire/fire_woosh_02.mp3'],
    owl: ['sounds/fire/owl_01.mp3', 'sounds/fire/owl_02.mp3', 'sounds/fire/owl_03.mp3'],
  },
  rainfall: {
    ambience: ['sounds/ambience/rain_01.mp3'],
    thunder: ['sounds/rain/thunder_01.mp3', 'sounds/rain/thunder_02.mp3', 'sounds/rain/thunder_03.mp3'],
  },
  ocean: {
    ambience: ['sounds/ambience/ocean_01.mp3'],
    events: ['sounds/ocean/ocean_dolphin_01.mp3', 'sounds/ocean/ocean_seagull_01.mp3', 'sounds/ocean/ocean_seagull_02.mp3'],
  },
  lotr: {
    ambience: ['sounds/ambience/lotr_01.mp3'],
  },
};

const BELL_PATHS = {
  timeup: 'sounds/time-up.mp3',
  mindfulness: 'sounds/mindfulness-bell.mp3',
};

function soundUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || './';
  return base.endsWith('/') ? `${base}${relPath}` : `${base}/${relPath}`;
}

interface ActiveNode {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  duration: number;
  startTime: number;
}

class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeAmbience = new Set<ActiveNode>();
  private activeEvents = new Set<ActiveNode>();
  private timeouts = new Set<number>();
  private baseVolume = 0.5;
  private enabled = false;
  private currentSoundscape: SoundscapeId | null = null;
  private ambienceMonitor: number | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private state = { common: 0, medium: 0, lastPlayed: {} as Record<string, string> };
  private onLoadingChange: ((loading: SoundscapeId | null) => void) | null = null;

  setLoadingListener(fn: (loading: SoundscapeId | null) => void) {
    this.onLoadingChange = fn;
  }

  init() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.gain.value = this.baseVolume;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setVolume(vol01: number) {
    this.baseVolume = Math.max(0, Math.min(1, vol01));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.baseVolume, this.ctx.currentTime, 0.08);
    }
  }

  private getAllTracks(type: SoundscapeId): string[] {
    const cfg = SOUND_CONFIG[type];
    return [
      ...(cfg.ambience || []),
      ...(cfg.common || []),
      ...(cfg.medium || []),
      ...(cfg.rare || []),
      ...(cfg.woosh || []),
      ...(cfg.owl || []),
      ...(cfg.thunder || []),
      ...(cfg.events || []),
    ];
  }

  async loadSoundscape(type: SoundscapeId) {
    if (!this.ctx) this.init();
    if (!this.ctx) return;
    const needed = this.getAllTracks(type);
    const keep = new Set([...needed, BELL_PATHS.timeup, BELL_PATHS.mindfulness]);
    // Evict decoded buffers from prior soundscapes to bound memory usage
    for (const key of this.buffers.keys()) {
      if (!keep.has(key)) this.buffers.delete(key);
    }
    const toLoad = needed.filter((src) => !this.buffers.has(src));
    if (!toLoad.length) return;
    this.onLoadingChange?.(type);
    try {
      await Promise.all(
        toLoad.map(async (src) => {
          try {
            const res = await fetch(soundUrl(src));
            if (!res.ok) return;
            const buf = await res.arrayBuffer();
            if (!this.ctx) return;
            const decoded = await this.ctx.decodeAudioData(buf);
            this.buffers.set(src, decoded);
          } catch {
            /* tolerate individual fetch/decode failures offline */
          }
        }),
      );
    } finally {
      this.onLoadingChange?.(null);
    }
  }

  async cacheSoundscapeOffline(type: SoundscapeId): Promise<number> {
    const tracks = this.getAllTracks(type);
    let ok = 0;
    await Promise.all(
      tracks.map(async (src) => {
        try {
          const res = await fetch(soundUrl(src));
          if (res.ok) ok += 1;
        } catch {
          /* ignore */
        }
      }),
    );
    return ok;
  }

  async apply(soundscape: SoundscapeId, enabled: boolean) {
    this.init();
    if (!this.ctx) return;
    const isSwitching = this.currentSoundscape !== soundscape && this.enabled && enabled;
    const isTurningOff = !enabled && this.enabled;
    this.enabled = enabled;
    this.currentSoundscape = soundscape;

    if (isTurningOff) {
      this.detachAndFadeOutAll(2);
      return;
    }

    if (enabled) {
      await this.loadSoundscape(soundscape);
      if (!this.enabled || this.currentSoundscape !== soundscape) return;
      if (isSwitching) this.detachAndFadeOutAll(4);
      if (this.activeAmbience.size === 0 || isSwitching) {
        this.startAmbience(soundscape);
        this.startEvents(soundscape);
      }
    }
  }

  private detachAndFadeOutAll(duration = 4) {
    if (!this.ctx) return;
    this.timeouts.forEach((id) => window.clearTimeout(id));
    this.timeouts.clear();
    if (this.ambienceMonitor !== null) {
      window.clearInterval(this.ambienceMonitor);
      this.ambienceMonitor = null;
    }
    const now = this.ctx.currentTime;
    const items = [...this.activeAmbience, ...this.activeEvents];
    this.activeAmbience.clear();
    this.activeEvents.clear();
    this.state = { common: 0, medium: 0, lastPlayed: {} };
    for (const item of items) {
      try {
        item.gainNode.gain.cancelScheduledValues(now);
        item.gainNode.gain.setValueAtTime(item.gainNode.gain.value, now);
        item.gainNode.gain.linearRampToValueAtTime(0, now + duration);
        item.source.stop(now + duration + 0.05);
      } catch {
        /* ignore */
      }
    }
  }

  private playAudio(src: string, isAmbience = false, onEnd?: () => void): ActiveNode | null {
    if (!this.ctx || !this.masterGain) return null;
    const buffer = this.buffers.get(src);
    if (!buffer) {
      onEnd?.();
      return null;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gainNode = this.ctx.createGain();
    const targetVol = isAmbience ? 1 : 0.7 + Math.random() * 0.3;

    let panner: StereoPannerNode | null = null;
    if (!isAmbience && this.ctx.createStereoPanner) {
      panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.random() - 0.5;
      source.playbackRate.value = 0.97 + Math.random() * 0.06;
    }
    gainNode.gain.value = 0;
    if (panner) {
      source.connect(panner);
      panner.connect(gainNode);
    } else {
      source.connect(gainNode);
    }
    gainNode.connect(this.masterGain);

    const now = this.ctx.currentTime;
    const fadeDuration = isAmbience ? Math.min(8, buffer.duration / 2) : 1.5;
    gainNode.gain.linearRampToValueAtTime(targetVol, now + fadeDuration);

    const wrapper: ActiveNode = { source, gainNode, duration: buffer.duration, startTime: now };
    if (isAmbience) this.activeAmbience.add(wrapper);
    else this.activeEvents.add(wrapper);

    source.onended = () => {
      if (isAmbience) this.activeAmbience.delete(wrapper);
      else this.activeEvents.delete(wrapper);
      onEnd?.();
    };
    source.start(now);
    return wrapper;
  }

  private startAmbience(type: SoundscapeId) {
    const tracks = SOUND_CONFIG[type].ambience;
    if (!tracks.length) return;
    let idx = Math.floor(Math.random() * tracks.length);
    const playNext = () => {
      if (!this.enabled || this.currentSoundscape !== type || !this.ctx) return;
      const wrapper = this.playAudio(tracks[idx], true);
      if (!wrapper) return;
      const crossfadeDuration = Math.min(8, wrapper.duration / 2);
      const crossfadeAt = Math.max(1, wrapper.duration - crossfadeDuration);
      if (this.ambienceMonitor !== null) window.clearInterval(this.ambienceMonitor);
      const monitor = window.setInterval(() => {
        if (!this.enabled || this.currentSoundscape !== type || !this.ctx) {
          window.clearInterval(monitor);
          return;
        }
        if (this.ctx.currentTime - wrapper.startTime >= crossfadeAt) {
          window.clearInterval(monitor);
          idx = (idx + 1) % tracks.length;
          playNext();
          const now = this.ctx.currentTime;
          wrapper.gainNode.gain.cancelScheduledValues(now);
          wrapper.gainNode.gain.setValueAtTime(wrapper.gainNode.gain.value, now);
          wrapper.gainNode.gain.linearRampToValueAtTime(0, now + crossfadeDuration);
        }
      }, 500);
      this.ambienceMonitor = monitor;
    };
    playNext();
  }

  private schedule(fn: () => void, minMs: number, maxMs: number) {
    const delay = minMs + Math.random() * (maxMs - minMs);
    const id = window.setTimeout(() => {
      this.timeouts.delete(id);
      if (this.enabled) fn();
    }, delay);
    this.timeouts.add(id);
  }

  private getRandomTrack(pool: string[] | undefined, tier: string): string | null {
    if (!pool || !pool.length) return null;
    const last = this.state.lastPlayed[tier];
    const avail = pool.filter((t) => t !== last);
    const list = avail.length ? avail : pool;
    const chosen = list[Math.floor(Math.random() * list.length)];
    this.state.lastPlayed[tier] = chosen;
    return chosen;
  }

  private triggerEvent(src: string | null, nextFn: () => void) {
    if (!src) { nextFn(); return; }
    if (this.activeEvents.size > 0) {
      this.schedule(() => this.triggerEvent(src, nextFn), 10000, 30000);
      return;
    }
    this.playAudio(src, false, nextFn);
  }

  private startEvents(type: SoundscapeId) {
    if (type === 'woodland') this.scheduleWoodland();
    else if (type === 'fireside') {
      this.schedulePool(SOUND_CONFIG.fireside.woosh, 'woosh', 240000, 480000);
      this.schedulePool(SOUND_CONFIG.fireside.owl, 'owl', 1200000, 2100000);
    } else if (type === 'rainfall') {
      this.schedulePool(SOUND_CONFIG.rainfall.thunder, 'thunder', 420000, 600000);
    } else if (type === 'ocean') {
      this.schedulePool(SOUND_CONFIG.ocean.events, 'ocean_events', 120000, 300000);
    }
  }

  private schedulePool(pool: string[] | undefined, tier: string, minMs: number, maxMs: number) {
    this.schedule(() => {
      const track = this.getRandomTrack(pool, tier);
      this.triggerEvent(track, () => this.schedulePool(pool, tier, minMs, maxMs));
    }, minMs, maxMs);
  }

  private scheduleWoodland() {
    this.schedule(() => {
      let pool = SOUND_CONFIG.woodland.common;
      let tier = 'common';
      if (this.state.common >= 2 + Math.floor(Math.random() * 2)) {
        pool = SOUND_CONFIG.woodland.medium;
        tier = 'medium';
        this.state.common = 0;
        this.state.medium += 1;
        if (this.state.medium >= 2 + Math.floor(Math.random() * 2)) {
          pool = SOUND_CONFIG.woodland.rare;
          tier = 'rare';
          this.state.medium = 0;
        }
      } else {
        this.state.common += 1;
      }
      const track = this.getRandomTrack(pool, tier);
      this.triggerEvent(track, () => this.scheduleWoodland());
    }, 120000, 360000);
  }

  async playBell(type: 'timeup' | 'mindfulness') {
    this.init();
    if (!this.ctx) return;
    const src = type === 'timeup' ? BELL_PATHS.timeup : BELL_PATHS.mindfulness;
    if (!this.buffers.has(src)) {
      try {
        const res = await fetch(soundUrl(src));
        if (res.ok) {
          const buf = await res.arrayBuffer();
          this.buffers.set(src, await this.ctx.decodeAudioData(buf));
        }
      } catch {
        /* ignore */
      }
    }
    const buffer = this.buffers.get(src);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.8;
    source.connect(gain);
    gain.connect(this.ctx.destination);
    source.start(this.ctx.currentTime);
  }
}

export const soundEngine = new SoundscapeEngine();

export function triggerHaptic(type: 'light' | 'medium' | 'heavy' | 'success' = 'light') {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    if (type === 'light') navigator.vibrate(12);
    else if (type === 'medium') navigator.vibrate(25);
    else if (type === 'heavy') navigator.vibrate([35, 40, 35]);
    else if (type === 'success') navigator.vibrate([15, 60, 25, 60, 40]);
  } catch {
    /* ignore */
  }
}
