// services/feedback.service.ts

/** Callado este rato tras un pitido, el motor de sonido se para: encendido gasta batería */
const SLEEP_AFTER_MS = 1000;

class FeedbackService {
    /** Uno para toda la app, creado con el primer pitido: cada motor de más gasta aunque calle */
    private audioContext: AudioContext | null = null;
    private sleepTimer: ReturnType<typeof setTimeout> | undefined;

    /** El motor en marcha. null: este navegador no tiene */
    private wakeEngine(): AudioContext | null {
        if (!this.audioContext && typeof window !== 'undefined') {
            const Engine = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
            if (Engine) this.audioContext = new Engine();
        }
        clearTimeout(this.sleepTimer);
        // Siempre, no solo si dice 'suspended': puede estar a medio parar
        void this.audioContext?.resume();
        return this.audioContext;
    }

    // 📳 Haptic Vibration
    vibrate(pattern: number | number[] = 200) {
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(pattern);
        }
    }

    // 🔊 Confirmation Sound (Beep)
    beep(type: 'success' | 'error' | 'alert' | 'scan' = 'success') {
        try {
            this.play(type);
        } catch {
            // Sin sonido se sigue igual: lo guardado está guardado
        }
    }

    private play(type: 'success' | 'error' | 'alert' | 'scan') {
        const engine = type === 'alert' ? null : this.wakeEngine(); // 'alert' no tiene sonido
        if (!engine) return;

        const oscillator = engine.createOscillator();
        const gainNode = engine.createGain();
        oscillator.onended = () => {
            clearTimeout(this.sleepTimer);
            this.sleepTimer = setTimeout(() => { void engine.suspend(); }, SLEEP_AFTER_MS);
        };

        oscillator.connect(gainNode);
        gainNode.connect(engine.destination);

        const now = engine.currentTime;

        if (type === 'success') {
            // High pitch short beep (cash register style)
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(880, now); // A5
            oscillator.frequency.exponentialRampToValueAtTime(1760, now + 0.1);
            gainNode.gain.setValueAtTime(0.5, now);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
            oscillator.start(now);
            oscillator.stop(now + 0.1);
        } else if (type === 'scan') {
            // Una pegatina leída: más bajo y suave que el de lote guardado
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(800, now);
            gainNode.gain.setValueAtTime(0.1, now);
            gainNode.gain.exponentialRampToValueAtTime(0.00001, now + 0.1);
            oscillator.start(now);
            oscillator.stop(now + 0.1);
        } else if (type === 'error') {
            // Low pitch long beep (Windows error style)
            oscillator.type = 'sawtooth';
            oscillator.frequency.setValueAtTime(150, now);
            gainNode.gain.setValueAtTime(0.5, now);
            gainNode.gain.linearRampToValueAtTime(0.01, now + 0.3);
            oscillator.start(now);
            oscillator.stop(now + 0.3);
        }
    }

    // Helper for full feedback
    triggerSuccess() {
        this.vibrate([100, 50, 100]); // Two short vibrations
        this.beep('success');
    }

    triggerError() {
        this.vibrate([400]); // One long vibration
        this.beep('error');
    }
}

export const feedbackService = new FeedbackService();
