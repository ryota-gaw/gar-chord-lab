// Music core reused from GAR STUDIO's chord-traction / composition-memo tools.
// Music core: chord specs, scales/diatonic chords, and the guitar voicing
// search (adapted from the user's コード牽引 page, same scoring taste).
export const chordName = (c) => c.rootName + c.suffix;
export const mod12 = (n) => ((n % 12) + 12) % 12;
// Root picker: flat spellings (Bb, Eb...), the way the user writes them.
export const ROOTS = [
    { pc: 0, name: "C" },
    { pc: 1, name: "D♭" },
    { pc: 2, name: "D" },
    { pc: 3, name: "E♭" },
    { pc: 4, name: "E" },
    { pc: 5, name: "F" },
    { pc: 6, name: "G♭" },
    { pc: 7, name: "G" },
    { pc: 8, name: "A♭" },
    { pc: 9, name: "A" },
    { pc: 10, name: "B♭" },
    { pc: 11, name: "B" },
];
export const QUALITIES = [
    { id: "maj", label: "Major", suffix: "", intervals: [0, 4, 7], degNums: [1, 3, 5], optional: [] },
    { id: "m", label: "m", suffix: "m", intervals: [0, 3, 7], degNums: [1, 3, 5], optional: [] },
    { id: "7", label: "7", suffix: "7", intervals: [0, 4, 7, 10], degNums: [1, 3, 5, 7], optional: [5] },
    { id: "maj7", label: "maj7", suffix: "maj7", intervals: [0, 4, 7, 11], degNums: [1, 3, 5, 7], optional: [5] },
    { id: "m7", label: "m7", suffix: "m7", intervals: [0, 3, 7, 10], degNums: [1, 3, 5, 7], optional: [5] },
    { id: "mMaj7", label: "mMaj7", suffix: "mMaj7", intervals: [0, 3, 7, 11], degNums: [1, 3, 5, 7], optional: [5] },
    { id: "m7b5", label: "m7♭5", suffix: "m7♭5", intervals: [0, 3, 6, 10], degNums: [1, 3, 5, 7], optional: [] },
    { id: "dim", label: "dim", suffix: "dim", intervals: [0, 3, 6], degNums: [1, 3, 5], optional: [] },
    { id: "dim7", label: "dim7", suffix: "dim7", intervals: [0, 3, 6, 9], degNums: [1, 3, 5, 7], optional: [] },
    { id: "aug", label: "aug", suffix: "aug", intervals: [0, 4, 8], degNums: [1, 3, 5], optional: [] },
    { id: "sus4", label: "sus4", suffix: "sus4", intervals: [0, 5, 7], degNums: [1, 4, 5], optional: [] },
    { id: "7sus4", label: "7sus4", suffix: "7sus4", intervals: [0, 5, 7, 10], degNums: [1, 4, 5, 7], optional: [5] },
    { id: "6", label: "6", suffix: "6", intervals: [0, 4, 7, 9], degNums: [1, 3, 5, 6], optional: [5] },
    { id: "m6", label: "m6", suffix: "m6", intervals: [0, 3, 7, 9], degNums: [1, 3, 5, 6], optional: [5] },
    { id: "add9", label: "add9", suffix: "add9", intervals: [0, 4, 7, 14], degNums: [1, 3, 5, 9], optional: [5] },
    { id: "madd9", label: "madd9", suffix: "madd9", intervals: [0, 3, 7, 14], degNums: [1, 3, 5, 9], optional: [5] },
    { id: "9", label: "9", suffix: "9", intervals: [0, 4, 7, 10, 14], degNums: [1, 3, 5, 7, 9], optional: [5] },
    { id: "maj9", label: "maj9", suffix: "maj9", intervals: [0, 4, 7, 11, 14], degNums: [1, 3, 5, 7, 9], optional: [5] },
    { id: "m9", label: "m9", suffix: "m9", intervals: [0, 3, 7, 10, 14], degNums: [1, 3, 5, 7, 9], optional: [5] },
    { id: "m911", label: "m9(11)", suffix: "m9(11)", intervals: [0, 3, 7, 10, 14, 17], degNums: [1, 3, 5, 7, 9, 11], optional: [5] },
];
export function specFromQuality(rootPc, rootName, q) {
    return {
        rootPc,
        rootName,
        suffix: q.suffix,
        intervals: [...q.intervals],
        degNums: [...q.degNums],
        optional: [...q.optional],
    };
}
export function qualityIdOf(spec) {
    const found = QUALITIES.find((q) => q.suffix === spec.suffix &&
        q.intervals.length === spec.intervals.length &&
        q.intervals.every((v, i) => v === spec.intervals[i]));
    return found?.id ?? null;
}
export const SCALES = [
    { id: "major", label: "Major", intervals: [0, 2, 4, 5, 7, 9, 11] },
    { id: "natminor", label: "Natural minor", intervals: [0, 2, 3, 5, 7, 8, 10] },
    { id: "harminor", label: "Harmonic minor", intervals: [0, 2, 3, 5, 7, 8, 11] },
    { id: "melminor", label: "Melodic minor", intervals: [0, 2, 3, 5, 7, 9, 11] },
    { id: "dorian", label: "Dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
    { id: "phrygian", label: "Phrygian", intervals: [0, 1, 3, 5, 7, 8, 10] },
    { id: "lydian", label: "Lydian", intervals: [0, 2, 4, 6, 7, 9, 11] },
    { id: "mixolydian", label: "Mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10] },
    { id: "locrian", label: "Locrian", intervals: [0, 1, 3, 5, 6, 8, 10] },
];
const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const NATURAL_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function signedDiff(a, b) {
    let d = mod12(a - b);
    if (d > 6)
        d -= 12;
    return d;
}
function accSymbol(acc) {
    if (acc === 1)
        return "♯";
    if (acc === -1)
        return "♭";
    if (acc === 2)
        return "𝄪";
    if (acc === -2)
        return "𝄫";
    return "";
}
// Spell a pitch class preferring the given letter (for 裏コード roots etc).
export function spellPc(pc, preferredLetter) {
    let best = null;
    let bestAbs = 99;
    for (const letter of LETTERS) {
        const acc = signedDiff(pc, NATURAL_PC[letter] ?? 0);
        const score = Math.abs(acc) * 10 + (letter === preferredLetter ? 0 : 1);
        if (score < bestAbs) {
            bestAbs = score;
            best = { pc, name: letter + accSymbol(acc), letter };
        }
    }
    return best ?? { pc, name: "C", letter: "C" };
}
export function spellScale(keyPc, keyName, scale) {
    const keyLetter = keyName.charAt(0);
    const start = Math.max(0, LETTERS.indexOf(keyLetter));
    return scale.intervals.map((interval, i) => {
        const letter = LETTERS[(start + i) % 7] ?? "C";
        const pc = mod12(keyPc + interval);
        const acc = signedDiff(pc, NATURAL_PC[letter] ?? 0);
        return { pc, name: letter + accSymbol(acc), letter };
    });
}
const ROMAN = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ"];
function qualitySuffix(third, fifth, seventh) {
    if (seventh === null) {
        if (third === 4 && fifth === 7)
            return "";
        if (third === 3 && fifth === 7)
            return "m";
        if (third === 3 && fifth === 6)
            return "dim";
        if (third === 4 && fifth === 8)
            return "aug";
        return "";
    }
    if (third === 4 && fifth === 7 && seventh === 11)
        return "maj7";
    if (third === 4 && fifth === 7 && seventh === 10)
        return "7";
    if (third === 3 && fifth === 7 && seventh === 10)
        return "m7";
    if (third === 3 && fifth === 7 && seventh === 11)
        return "mMaj7";
    if (third === 3 && fifth === 6 && seventh === 10)
        return "m7♭5";
    if (third === 3 && fifth === 6 && seventh === 9)
        return "dim7";
    if (third === 4 && fifth === 8 && seventh === 11)
        return "augmaj7";
    if (third === 4 && fifth === 8 && seventh === 10)
        return "aug7";
    return "7";
}
function romanFor(degree, third, fifth, seventh) {
    let base = ROMAN[degree] ?? "";
    if (third === 3)
        base = base.toLowerCase();
    if (fifth === 6)
        base += "°";
    if (fifth === 8)
        base += "+";
    if (seventh !== null)
        base += seventh === 11 ? "maj7" : "7";
    return base;
}
export function diatonicChords(keyPc, keyName, scale, seventh) {
    const scaleNotes = spellScale(keyPc, keyName, scale);
    const chords = [];
    for (let d = 0; d < 7; d++) {
        const root = scaleNotes[d];
        if (!root)
            continue;
        const steps = seventh ? [0, 2, 4, 6] : [0, 2, 4];
        const degNums = seventh ? [1, 3, 5, 7] : [1, 3, 5];
        const intervals = steps.map((step) => {
            const scaleDeg = (d + step) % 7;
            const octaveUp = Math.floor((d + step) / 7);
            return (scale.intervals[scaleDeg] ?? 0) + 12 * octaveUp - (scale.intervals[d] ?? 0);
        });
        const third = intervals[1] ?? 4;
        const fifth = intervals[2] ?? 7;
        const sev = seventh ? (intervals[3] ?? null) : null;
        chords.push({
            degree: d,
            roman: romanFor(d, third, fifth, sev),
            root,
            spec: {
                rootPc: root.pc,
                rootName: root.name,
                suffix: qualitySuffix(third, fifth, sev),
                intervals,
                degNums,
                optional: seventh ? [5] : [],
            },
        });
    }
    return { scaleNotes, chords };
}
export const VARIANTS = [
    { id: "base", label: "Base" },
    { id: "add9", label: "add9" },
    { id: "m9", label: "m9" },
    { id: "m911", label: "m9(11)" },
    { id: "sub", label: "Sub" },
];
export function variantSpec(chord, variant) {
    if (variant === "base")
        return chord.spec;
    if (variant === "sub") {
        const subPc = mod12(chord.root.pc + 6);
        const preferred = LETTERS[(LETTERS.indexOf(chord.root.letter) + 4) % 7] ?? "C";
        const subRoot = spellPc(subPc, preferred);
        return {
            rootPc: subRoot.pc,
            rootName: subRoot.name,
            suffix: "7",
            intervals: [0, 4, 7, 10],
            degNums: [1, 3, 5, 7],
            optional: [5],
        };
    }
    const q = QUALITIES.find((item) => item.id === variant);
    if (!q)
        return chord.spec;
    return specFromQuality(chord.root.pc, chord.root.name, q);
}
// ---- guitar voicing search (standard tuning, low E -> high e) ----
export const OPEN_MIDI = [40, 45, 50, 55, 59, 64];
export const STRING_NAMES = ["6th string", "5th string", "4th string", "3rd string", "2nd string", "1st string"];
function scoreVoicing(frets) {
    const sounded = [];
    const fretted = [];
    let openCount = 0;
    for (let s = 0; s < 6; s++) {
        const f = frets[s] ?? -1;
        if (f >= 0)
            sounded.push(s);
        if (f > 0)
            fretted.push(f);
        if (f === 0)
            openCount++;
    }
    const minF = fretted.length ? Math.min(...fretted) : 0;
    const maxF = fretted.length ? Math.max(...fretted) : 0;
    const span = fretted.length > 1 ? maxF - minF : 0;
    const bassString = sounded[0] ?? 0;
    let score = minF * 3 + maxF * 2 + span * 8 + fretted.length - sounded.length * 10 + bassString * 4;
    if (span >= 3)
        score += 12;
    if (span >= 4)
        score += 18;
    if (maxF <= 4)
        score -= openCount * 3;
    if (openCount > 0 && minF >= 3)
        score += openCount * 10;
    if (minF > 0) {
        const barreIdx = [];
        for (let i = 0; i < 6; i++)
            if (frets[i] === minF)
                barreIdx.push(i);
        if (barreIdx.length >= 3) {
            const from = barreIdx[0] ?? 0;
            const to = barreIdx[barreIdx.length - 1] ?? 0;
            for (let i = from; i <= to; i++)
                if (frets[i] === 0)
                    score += 30;
        }
    }
    if (maxF >= 4) {
        for (let i = 1; i < 5; i++)
            if (frets[i] === 0)
                score += 12;
    }
    if (minF === 1) {
        // an open string cannot ring through an index-finger mini-barre
        // covering 2+ strings at the 1st fret on the high side
        for (let ok = 0; ok < 6; ok++) {
            if (frets[ok] !== 0)
                continue;
            let below = false;
            let aboveCount = 0;
            for (let j = 0; j < ok; j++)
                if (frets[j] === 1)
                    below = true;
            for (let j = ok + 1; j < 6; j++)
                if (frets[j] === 1)
                    aboveCount++;
            if (below && aboveCount >= 2)
                score += 30;
        }
    }
    if (bassString >= 3)
        score += 15;
    for (let m = (sounded[0] ?? 0); m < (sounded[sounded.length - 1] ?? 0); m++) {
        if ((frets[m] ?? -1) < 0)
            score += 35;
    }
    if (fretted.length >= 5) {
        const atMin = fretted.filter((f) => f === minF).length;
        if (fretted.length - atMin > 3)
            score += 12;
    }
    // a barre plus notes stretched 3+ frets away is barely a real shape
    if (span >= 3) {
        const atMin = fretted.filter((f) => f === minF).length;
        const atMax = fretted.filter((f) => f === maxF).length;
        if (atMin >= 3 && atMax >= 2)
            score += 25;
        else if (atMin >= 3)
            score += 15;
    }
    return score;
}
function searchVoicings(spec, maxSpan, minSounded) {
    const pcSet = new Set();
    const required = new Set();
    spec.intervals.forEach((interval, i) => {
        const pc = mod12(spec.rootPc + interval);
        pcSet.add(pc);
        const degNum = spec.degNums[i] ?? 0;
        if (spec.optional.includes(degNum))
            return;
        // a perfect 5th may drop out of small high-string shapes;
        // an altered 5th (♭5・♯5) is the chord's identity
        if (degNum === 5 && interval === 7 && spec.intervals.length >= 4)
            return;
        required.add(pc);
    });
    const bassPc = spec.rootPc;
    const options = OPEN_MIDI.map((open) => {
        const opts = [-1];
        for (let f = 0; f <= 15; f++)
            if (pcSet.has(mod12(open + f)))
                opts.push(f);
        return opts;
    });
    const results = [];
    const current = [-1, -1, -1, -1, -1, -1];
    const dfs = (s, minF, maxF) => {
        if (s === 6) {
            const sounded = current.filter((f) => f >= 0);
            if (sounded.length < minSounded)
                return;
            const present = new Set();
            let lowestPc = null;
            for (let i = 0; i < 6; i++) {
                const f = current[i] ?? -1;
                if (f >= 0) {
                    const pc = mod12((OPEN_MIDI[i] ?? 0) + f);
                    present.add(pc);
                    if (lowestPc === null)
                        lowestPc = pc;
                }
            }
            if (lowestPc !== bassPc)
                return;
            for (const pc of required)
                if (!present.has(pc))
                    return;
            const fretted = current.filter((f) => f > 0);
            const mx = fretted.length ? Math.max(...fretted) : 0;
            const mn = fretted.length ? Math.min(...fretted) : 0;
            const hasOpen = current.includes(0);
            if (hasOpen && (mx > 5 || mn > 4))
                return;
            if (mx - mn >= 4 && fretted.length >= 4)
                return; // unplayable stretch
            const missing = spec.intervals.filter((interval) => !present.has(mod12(spec.rootPc + interval))).length;
            let bassString = 0;
            while ((current[bassString] ?? -1) < 0)
                bassString++;
            results.push({
                frets: [...current],
                score: scoreVoicing(current) + missing * 7,
                minF: mn,
                maxF: mx,
                hasOpen,
                bassString,
                bassFret: current[bassString] ?? 0,
            });
            return;
        }
        for (const f of options[s] ?? []) {
            let nMin = minF;
            let nMax = maxF;
            if (f > 0) {
                nMin = Math.min(minF, f);
                nMax = Math.max(maxF, f);
                if (nMax - nMin > maxSpan)
                    continue;
            }
            current[s] = f;
            dfs(s + 1, nMin, nMax);
        }
        current[s] = -1;
    };
    dfs(0, 99, -1);
    results.sort((a, b) => a.score - b.score);
    return results;
}
// A chord's shape depends on which string the root sits on: 6弦ルート,
// 5弦ルート, 4弦ルート, 3弦ルート are different diagrams, each also
// splitting into open-string and closed (barre) forms. Collect the best
// shape of every family.
const patternCache = new Map();
export function collectPatterns(spec) {
    const key = `${spec.rootPc}|${spec.intervals.join(",")}|${spec.optional.join(",")}`;
    const cached = patternCache.get(key);
    if (cached)
        return cached;
    const tries = [
        [4, 3],
        [5, 3],
        [6, 3],
        [6, 2],
    ];
    let found = [];
    for (const [span, minSounded] of tries) {
        found = searchVoicings(spec, span, minSounded);
        if (found.length)
            break;
    }
    const groups = new Map();
    for (const v of found) {
        const groupKey = `${v.bassString}|${v.hasOpen ? "open" : "closed"}`;
        if (!groups.has(groupKey))
            groups.set(groupKey, v);
    }
    let patterns = [...groups.values()];
    patterns = patterns.filter((v) => {
        if (v.bassFret >= 12 &&
            patterns.some((o) => o !== v && o.bassString === v.bassString && o.bassFret < 12))
            return false;
        if (v.bassString === 3 && !v.hasOpen && v.minF >= 10 && groups.has("3|open"))
            return false;
        return true;
    });
    patterns = patterns.filter((v) => {
        if (v.maxF - v.minF < 4)
            return true;
        return !patterns.some((o) => o !== v && o.bassString === v.bassString);
    });
    patterns.sort((a, b) => a.bassString - b.bassString || a.minF - b.minF || a.score - b.score);
    const result = { best: found[0] ?? null, patterns };
    patternCache.set(key, result);
    return result;
}
export function fretNotation(frets) {
    const parts = frets.map((f) => (f < 0 ? "x" : String(f)));
    const wide = frets.some((f) => f >= 10);
    return parts.join(wide ? "-" : "");
}
export function patternLabel(v) {
    const where = (STRING_NAMES[v.bassString] ?? "") +
        (v.bassFret === 0 ? "open" : `fret ${v.bassFret}`);
    return `${where} root`;
}
export function guitarPitches(frets) {
    const out = [];
    for (let s = 0; s < 6; s++) {
        const f = frets[s] ?? -1;
        if (f >= 0)
            out.push((OPEN_MIDI[s] ?? 0) + f);
    }
    return out;
}
// Pitch class sounded on a string, for diagram dot colouring.
export function stringPc(stringIndex, fret) {
    return mod12((OPEN_MIDI[stringIndex] ?? 0) + fret);
}
// ---- reverse lookup: frets -> chord name candidates ----
export const PC_NAMES_FLAT = [
    "C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B",
];
// Extra shapes only the reverse lookup needs to recognise.
const REVERSE_EXTRA = [
    { id: "5", label: "5", suffix: "5", intervals: [0, 7], degNums: [1, 5], optional: [] },
    { id: "sus2", label: "sus2", suffix: "sus2", intervals: [0, 2, 7], degNums: [1, 2, 5], optional: [] },
    { id: "aug7", label: "aug7", suffix: "aug7", intervals: [0, 4, 8, 10], degNums: [1, 3, 5, 7], optional: [] },
    { id: "augmaj7", label: "augmaj7", suffix: "augmaj7", intervals: [0, 4, 8, 11], degNums: [1, 3, 5, 7], optional: [] },
    { id: "7b5", label: "7♭5", suffix: "7♭5", intervals: [0, 4, 6, 10], degNums: [1, 3, 5, 7], optional: [] },
    { id: "11", label: "11", suffix: "11", intervals: [0, 4, 7, 10, 14, 17], degNums: [1, 3, 5, 7, 9, 11], optional: [5, 9] },
    { id: "13", label: "13", suffix: "13", intervals: [0, 4, 7, 10, 14, 21], degNums: [1, 3, 5, 7, 9, 13], optional: [5, 9] },
    // 11 family: the 11th (or ♯11) riding on a triad / 7th chord,
    // e.g. F・B♭・E・A・C = Fmaj7(11).
    { id: "add11", label: "add11", suffix: "add11", intervals: [0, 4, 7, 17], degNums: [1, 3, 5, 11], optional: [5] },
    { id: "madd11", label: "madd11", suffix: "madd11", intervals: [0, 3, 7, 17], degNums: [1, 3, 5, 11], optional: [5] },
    { id: "maj711", label: "maj7(11)", suffix: "maj7(11)", intervals: [0, 4, 7, 11, 17], degNums: [1, 3, 5, 7, 11], optional: [5] },
    { id: "maj911", label: "maj9(11)", suffix: "maj9(11)", intervals: [0, 4, 7, 11, 14, 17], degNums: [1, 3, 5, 7, 9, 11], optional: [5] },
    { id: "711", label: "7(11)", suffix: "7(11)", intervals: [0, 4, 7, 10, 17], degNums: [1, 3, 5, 7, 11], optional: [5] },
    { id: "m711", label: "m7(11)", suffix: "m7(11)", intervals: [0, 3, 7, 10, 17], degNums: [1, 3, 5, 7, 11], optional: [5] },
    { id: "mMaj711", label: "mMaj7(11)", suffix: "mMaj7(11)", intervals: [0, 3, 7, 11, 17], degNums: [1, 3, 5, 7, 11], optional: [5] },
    { id: "maj7s11", label: "maj7(♯11)", suffix: "maj7(♯11)", intervals: [0, 4, 7, 11, 18], degNums: [1, 3, 5, 7, 11], optional: [5] },
    { id: "maj9s11", label: "maj9(♯11)", suffix: "maj9(♯11)", intervals: [0, 4, 7, 11, 14, 18], degNums: [1, 3, 5, 7, 9, 11], optional: [5] },
    { id: "7s11", label: "7(♯11)", suffix: "7(♯11)", intervals: [0, 4, 7, 10, 18], degNums: [1, 3, 5, 7, 11], optional: [5] },
    { id: "9s11", label: "9(♯11)", suffix: "9(♯11)", intervals: [0, 4, 7, 10, 14, 18], degNums: [1, 3, 5, 7, 9, 11], optional: [5] },
];
const DEG_LETTER_OFFSET = {
    1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 9: 1, 11: 3, 13: 5,
};
const DEG_NATURAL_SEMIS = {
    1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11, 9: 14, 11: 17, 13: 21,
};
export function degreeLabel(interval, degNum) {
    const diff = interval - (DEG_NATURAL_SEMIS[degNum] ?? 0);
    const acc = diff > 0 ? "♯".repeat(diff) : diff < 0 ? "♭".repeat(-diff) : "";
    return `${acc}${degNum}`;
}
// Spell a chord's root + tones with the least accidental clutter.
function spellChord(rootPc, intervals, degNums) {
    let best = null;
    for (const letter of LETTERS) {
        const rootAcc = signedDiff(rootPc, NATURAL_PC[letter] ?? 0);
        if (Math.abs(rootAcc) > 1)
            continue;
        const rootIdx = LETTERS.indexOf(letter);
        const toneNames = intervals.map((interval, i) => {
            const degNum = degNums[i] ?? 1;
            const toneLetter = LETTERS[(rootIdx + (DEG_LETTER_OFFSET[degNum] ?? 0)) % 7] ?? "C";
            const acc = signedDiff(mod12(rootPc + interval), NATURAL_PC[toneLetter] ?? 0);
            return toneLetter + accSymbol(acc);
        });
        const clutter = toneNames.reduce((sum, n) => sum + (n.includes("𝄪") || n.includes("𝄫") ? 4 : n.length - 1), 0);
        // prefer flat roots on ties (Bb, Eb...), matching how the user writes
        const score = clutter * 10 + (rootAcc === 1 ? 1 : 0);
        if (!best || score < best.score) {
            best = { rootName: letter + accSymbol(rootAcc), toneNames, score };
        }
    }
    if (best)
        return { rootName: best.rootName, toneNames: best.toneNames };
    return {
        rootName: PC_NAMES_FLAT[rootPc] ?? "C",
        toneNames: intervals.map((interval) => PC_NAMES_FLAT[mod12(rootPc + interval)] ?? "?"),
    };
}
export function reverseLookup(frets) {
    const sounded = [];
    frets.forEach((f, s) => {
        if (f >= 0)
            sounded.push({ string: s, pc: stringPc(s, f) });
    });
    return lookupPcs(sounded.map((n) => n.pc));
}
// Piano reverse lookup: selected MIDI notes (lowest = bass) -> candidates.
export function reverseLookupNotes(midis) {
    const sorted = [...new Set(midis)].sort((a, b) => a - b);
    return lookupPcs(sorted.map((m) => mod12(m)));
}
function lookupPcs(soundedPcsInOrder) {
    const pcs = [...new Set(soundedPcsInOrder)];
    const noteNames = pcs.map((pc) => PC_NAMES_FLAT[pc] ?? "?");
    if (soundedPcsInOrder.length < 2 || pcs.length < 2) {
        return { soundedPcs: pcs, noteNames, candidates: [] };
    }
    const bassPc = soundedPcsInOrder[0] ?? 0;
    const candidates = [];
    for (const rootPc of pcs) {
        for (const q of [...QUALITIES, ...REVERSE_EXTRA]) {
            const tonePcs = q.intervals.map((interval) => mod12(rootPc + interval));
            // every sounded note must belong to the chord
            if (pcs.some((pc) => !tonePcs.includes(pc)))
                continue;
            const missingIdx = tonePcs
                .map((pc, i) => (pcs.includes(pc) ? -1 : i))
                .filter((i) => i >= 0);
            // root is sounded by construction; a missing 3rd/4th with no
            // characteristic tone makes the name a guess, so penalise hard
            let score = 100 - q.intervals.length;
            const missingLabels = [];
            for (const i of missingIdx) {
                const degNum = q.degNums[i] ?? 0;
                const interval = q.intervals[i] ?? 0;
                missingLabels.push(degreeLabel(interval, degNum));
                if (q.optional.includes(degNum) || (degNum === 5 && interval === 7))
                    score -= 3;
                else if (degNum === 3 || degNum === 4 || degNum === 2)
                    score -= 30;
                else
                    score -= 14;
            }
            const isInversion = bassPc !== rootPc;
            if (isInversion)
                score -= 8;
            if (score < 40)
                continue;
            const { rootName, toneNames } = spellChord(rootPc, q.intervals, q.degNums);
            const bassToneIdx = tonePcs.indexOf(bassPc);
            const bassName = bassToneIdx >= 0 ? (toneNames[bassToneIdx] ?? "?") : (PC_NAMES_FLAT[bassPc] ?? "?");
            const spec = {
                rootPc,
                rootName,
                suffix: q.suffix,
                intervals: [...q.intervals],
                degNums: [...q.degNums],
                optional: [...q.optional],
            };
            candidates.push({
                spec,
                displayName: isInversion
                    ? `${chordName(spec)}/${bassName}`
                    : chordName(spec),
                bassName,
                isInversion,
                exact: missingIdx.length === 0,
                missingLabels,
                tones: q.intervals.map((interval, i) => ({
                    name: toneNames[i] ?? "?",
                    degree: degreeLabel(interval, q.degNums[i] ?? 1),
                    present: pcs.includes(tonePcs[i] ?? -1),
                    isRoot: (q.degNums[i] ?? 0) === 1,
                })),
                score,
            });
        }
    }
    candidates.sort((a, b) => b.score - a.score);
    const seen = new Set();
    const deduped = candidates.filter((c) => {
        if (seen.has(c.displayName))
            return false;
        seen.add(c.displayName);
        return true;
    });
    // When a clean reading exists (exact, or only the perfect 5th omitted),
    // drop speculative readings that omit characteristic tones — a plain
    // C triad is C, not "C7 with the ♭7 omitted".
    const clean = deduped.filter((c) => c.exact || c.missingLabels.every((label) => label === "5"));
    return {
        soundedPcs: pcs,
        noteNames,
        candidates: (clean.length ? clean : deduped).slice(0, 6),
    };
}
