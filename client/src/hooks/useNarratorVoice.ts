import { useCallback, useEffect, useRef } from 'react';
import type { NarrationEvent } from '../../../shared/src/types';

/**
 * Provides Vietnamese Web Speech API narration ("Quản Trò") and
 * atmospheric Web Audio API cues (night drone, dawn chime, alert thud, victory chord).
 */
export function useNarratorVoice(
  latestNarration: NarrationEvent | null,
  enabled: boolean,
  isHostOrSpeaker: boolean,
) {
  const spokenIdRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playToneCue = useCallback((mood: NarrationEvent['mood']) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const now = ctx.currentTime;

      const playNote = (
        freqStart: number,
        freqEnd: number,
        type: OscillatorType,
        duration: number,
        delay = 0,
        peakGain = 0.07,
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, now + delay);
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, freqEnd),
          now + delay + duration,
        );
        gain.gain.setValueAtTime(0.001, now + delay);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + delay + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + duration + 0.03);
      };

      if (mood === 'NIGHT') {
        playNote(196, 110, 'sine', 0.85, 0, 0.09);
        playNote(293.66, 220, 'triangle', 0.65, 0.12, 0.05);
      } else if (mood === 'DAWN') {
        playNote(440, 587.33, 'triangle', 0.45, 0, 0.07);
        playNote(587.33, 880, 'sine', 0.55, 0.14, 0.06);
      } else if (mood === 'ALERT') {
        playNote(160, 75, 'sawtooth', 0.35, 0, 0.08);
        playNote(140, 65, 'sawtooth', 0.4, 0.2, 0.07);
      } else if (mood === 'VICTORY') {
        playNote(523.25, 523.25, 'triangle', 0.4, 0, 0.07);
        playNote(659.25, 659.25, 'triangle', 0.4, 0.12, 0.07);
        playNote(783.99, 783.99, 'triangle', 0.65, 0.24, 0.08);
      } else {
        playNote(523.25, 493.88, 'sine', 0.28, 0, 0.05);
      }
    } catch {
      // Ignore audio autoplay blocks cleanly
    }
  }, []);

  useEffect(() => {
    if (!latestNarration) return;
    if (spokenIdRef.current === latestNarration.id) return;
    spokenIdRef.current = latestNarration.id;

    if (!enabled) return;

    playToneCue(latestNarration.mood);

    if (!isHostOrSpeaker || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(latestNarration.text);
      utterance.lang = 'vi-VN';
      utterance.rate = 0.98;
      utterance.pitch = 0.95;

      const voices = window.speechSynthesis.getVoices();
      const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
      if (viVoice) {
        utterance.voice = viVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech synthesis optional
    }
  }, [latestNarration, enabled, isHostOrSpeaker, playToneCue]);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  return { stopSpeech, playToneCue };
}
