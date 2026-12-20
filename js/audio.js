import { OPEN_MIDI, guitarPitches } from "./music.js";
let audioCtx = null;
function ensureAudio() {
    if (!audioCtx) {
        const AC = window.AudioContext ??
            window
                .webkitAudioContext;
        if (!AC)
            return null;
        audioCtx = new AC();
    }
    if (audioCtx.state === "suspended")
        void audioCtx.resume();
    return audioCtx;
}
function playTone(midi, startAt, dur, peak, dest, sources) {
    const ctx = audioCtx;
    if (!ctx)
        return;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(peak, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, startAt + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2600;
    const osc1 = ctx.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.value = freq;
    const osc2 = ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.value = freq * 2;
    const gain2 = ctx.createGain();
    gain2.gain.value = 0.35;
    osc1.connect(filter);
    osc2.connect(gain2);
    gain2.connect(filter);
    filter.connect(gain);
    gain.connect(dest ?? ctx.destination);
    osc1.start(startAt);
    osc2.start(startAt);
    osc1.stop(startAt + dur + 0.05);
    osc2.stop(startAt + dur + 0.05);
    if (sources) {
        sources.add(osc1);
        sources.add(osc2);
        osc1.onended = () => sources.delete(osc1);
        osc2.onended = () => sources.delete(osc2);
    }
}
function strum(frets, startAt, dur, peak, dest, sources) {
    guitarPitches(frets).forEach((midi, i) => {
        playTone(midi, startAt + i * 0.045, dur, peak, dest, sources);
    });
}
// Piano-ish tone: bright attack, stacked harmonics, long natural decay.
function playPianoTone(midi, startAt, dur, peak, dest, sources) {
    const ctx = audioCtx;
    if (!ctx)
        return;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(peak, startAt + 0.008);
    gain.gain.exponentialRampToValueAtTime(peak * 0.35, startAt + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0008, startAt + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(6500, freq * 9), startAt);
    filter.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 2.5), startAt + dur * 0.7);
    filter.connect(gain);
    gain.connect(dest ?? ctx.destination);
    const partials = [[1, 1], [2, 0.55], [3, 0.28], [4, 0.14], [5, 0.07]];
    for (const [mult, amp] of partials) {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = freq * mult * (1 + (mult - 1) * 0.0004);
        const og = ctx.createGain();
        og.gain.value = amp;
        osc.connect(og);
        og.connect(filter);
        osc.start(startAt);
        osc.stop(startAt + dur + 0.05);
        if (sources) {
            sources.add(osc);
            osc.onended = () => sources.delete(osc);
        }
    }
}
function pianoChord(midis, startAt, dur, peak, dest, sources) {
    [...midis].sort((a, b) => a - b).forEach((midi, i) => {
        playPianoTone(midi, startAt + i * 0.012, dur, peak, dest, sources);
    });
}
// Root-position piano voicing for a chord spec, with a low root underneath.
export function pianoMidisForSpec(spec, bassPc) {
    let rootMidi = 48 + spec.rootPc;
    if (rootMidi > 53)
        rootMidi -= 12;
    let tones = spec.intervals.map((interval) => rootMidi + interval);
    if (bassPc !== undefined && bassPc !== spec.rootPc) {
        const bassMidi = 40 + ((bassPc - 4 + 12) % 12); // E2..E♭3 range
        tones = tones.map((m) => {
            while (m <= bassMidi)
                m += 12;
            return m;
        });
        return [bassMidi, ...tones];
    }
    return [rootMidi - 12, ...tones];
}
function click(startAt, accent, dest, sources) {
    const ctx = audioCtx;
    if (!ctx)
        return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = accent ? 1560 : 1040;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(accent ? 0.12 : 0.07, startAt);
    gain.gain.exponentialRampToValueAtTime(0.0008, startAt + 0.07);
    osc.connect(gain);
    gain.connect(dest ?? ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + 0.09);
    if (sources) {
        sources.add(osc);
        osc.onended = () => sources.delete(osc);
    }
}
// Hear a single string/fret right now (reverse-lookup board tap).
export function playNoteAt(stringIndex, fret) {
    const ctx = ensureAudio();
    if (!ctx)
        return;
    const open = OPEN_MIDI[stringIndex];
    if (open === undefined)
        return;
    playTone(open + fret, ctx.currentTime + 0.02, 1.6, 0.2);
}
// Hear a single piano key right now.
export function playMidi(midi) {
    const ctx = ensureAudio();
    if (!ctx)
        return;
    playPianoTone(midi, ctx.currentTime + 0.02, 2.2, 0.22);
}
// Hear one chord right now. Guitar strums the shape; piano plays the
// spec's tones (or explicit midis when a piano voicing was chosen).
export function playFrets(frets, instrument = "guitar", spec = null, midis = null) {
    const ctx = ensureAudio();
    if (!ctx)
        return;
    if (instrument === "piano") {
        const notes = midis && midis.length ? midis
            : spec ? pianoMidisForSpec(spec)
            : guitarPitches(frets);
        pianoChord(notes, ctx.currentTime + 0.02, 2.4, 0.17);
    }
    else {
        strum(frets, ctx.currentTime + 0.02, 1.9, 0.16);
    }
}
const resolveFlag = (flag) => typeof flag === "function" ? flag() : flag;
// Only one progression may sound at a time, whatever the UI state says.
// Starting a new one silences the previous one first, so repeated taps
// can never stack playbacks on top of each other.
let activeStop = null;
// Play a progression: one chord per bar (4 beats), strummed on beats 1 and 3.
// Empty bars rest. Returns a stop function that silences the sound
// immediately, including notes already scheduled for later bars.
export function playProgression(bars, opts) {
    activeStop?.();
    activeStop = null;
    const ctx = ensureAudio();
    if (!ctx || bars.length === 0) {
        opts.onEnd();
        return () => { };
    }
    const beatSec = 60 / opts.tempo;
    const barSec = beatSec * 4;
    const cycleSec = barSec * bars.length;
    // All of this playback's sound goes through one master gain. Stop ramps
    // it to zero and disconnects it, so even oscillators scheduled seconds
    // ahead (the rest of the cycle) go silent at once.
    const master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
    const sources = new Set();
    const timers = new Set();
    let stopped = false;
    const later = (atCtxTime, fn) => {
        const delayMs = Math.max(0, (atCtxTime - ctx.currentTime) * 1000);
        const timer = setTimeout(() => {
            timers.delete(timer);
            if (!stopped)
                fn();
        }, delayMs);
        timers.add(timer);
    };
    const teardown = (silenceNow) => {
        timers.forEach(clearTimeout);
        timers.clear();
        if (silenceNow) {
            const now = ctx.currentTime;
            master.gain.cancelScheduledValues(now);
            master.gain.setValueAtTime(master.gain.value, now);
            master.gain.linearRampToValueAtTime(0, now + 0.03);
            sources.forEach((source) => {
                try {
                    source.stop(now + 0.05);
                }
                catch {
                    // Already stopped; the disconnected master keeps it silent.
                }
            });
            setTimeout(() => master.disconnect(), 100);
        }
        else {
            master.disconnect();
        }
        sources.clear();
    };
    const stop = () => {
        if (stopped)
            return;
        stopped = true;
        if (activeStop === stop)
            activeStop = null;
        teardown(true);
    };
    const scheduleCycle = (cycleStartCtxTime) => {
        if (stopped)
            return;
        const clickOn = resolveFlag(opts.clickOn);
        bars.forEach((slot, i) => {
            const barStart = cycleStartCtxTime + i * barSec;
            if (slot) {
                if (opts.instrument === "piano") {
                    const notes = slot.pianoMidis && slot.pianoMidis.length
                        ? slot.pianoMidis : pianoMidisForSpec(slot);
                    pianoChord(notes, barStart, barSec * 0.95, 0.17, master, sources);
                    pianoChord(notes, barStart + beatSec * 2, barSec * 0.45, 0.11, master, sources);
                }
                else {
                    strum(slot.frets, barStart, barSec * 0.95, 0.16, master, sources);
                    strum(slot.frets, barStart + beatSec * 2, barSec * 0.45, 0.1, master, sources);
                }
            }
            if (clickOn) {
                for (let b = 0; b < 4; b++) {
                    click(barStart + b * beatSec, b === 0, master, sources);
                }
            }
            later(barStart, () => opts.onBar(i));
        });
        later(cycleStartCtxTime + cycleSec, () => {
            if (resolveFlag(opts.loop)) {
                scheduleCycle(cycleStartCtxTime + cycleSec);
            }
            else {
                stopped = true;
                if (activeStop === stop)
                    activeStop = null;
                teardown(false);
                opts.onEnd();
            }
        });
    };
    activeStop = stop;
    scheduleCycle(ctx.currentTime + 0.06);
    return stop;
}
