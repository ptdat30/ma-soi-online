import { useCallback, useEffect, useRef } from 'react';
import type { NarrationEvent } from '../../../shared/src/types';

/**
 * Provides Vietnamese Web Speech API narration ("Quản Trò") and
 * lightweight synthesized Web Audio API cues (chime/wake/dawn) with zero external audio files.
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (mood === 'NIGHT') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(329.63, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.45);
      } else if (mood === 'DAWN') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.35);
      } else if (mood === 'ALERT') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(293.66, now);
        osc.frequency.setValueAtTime(246.94, now + 0.15);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
      }

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.52);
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

    // Only speak full TTS on the Host/Speaker device (or when user explicitly enabled voice)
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
