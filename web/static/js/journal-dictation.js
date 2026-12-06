// ===== DICTARE ÎN JURNAL =====
// Butonul de microfon de lângă textarea: vorbești, textul intră la cursor
// (nu înlocuiește ce ai scris deja).
//
// Două căi:
//  1. Web Speech API (Chrome, Safari pe iPhone): text live cât vorbești.
//  2. Înregistrare WAV → /api/journal/transcribe (Gemini) — pentru browsere
//     fără recunoaștere (Chromium de pe Pi n-are cheile Google și dă „network").
//     Dacă (1) pică așa, trecem singuri pe (2) și ținem minte alegerea.
//
// Nimic nu rulează în buclă: ascultarea pornește la apăsare și se oprește la
// a doua apăsare sau după o pauză.

(function () {
    'use strict';

    const LANG = 'ro-RO';
    const MODE_KEY = 'chronos.dictation.mode';          // 'speech' | 'record'
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const AC = window.AudioContext || window.webkitAudioContext;

    const canRecord = () => !!(window.isSecureContext && navigator.mediaDevices
        && navigator.mediaDevices.getUserMedia && AC);
    const storedMode = () => { try { return localStorage.getItem(MODE_KEY); } catch (e) { return null; } };
    const rememberMode = (m) => { try { localStorage.setItem(MODE_KEY, m); } catch (e) { /* fără storage */ } };
    const useSpeech = () => !!SR && !(storedMode() === 'record' && canRecord());

    const MSG = {
        insecure: 'Microfonul merge doar pe o adresă sigură (https sau localhost). Deschide Chronos prin https și încearcă din nou.',
        unsupported: 'Browserul ăsta nu știe să asculte. Încearcă din Chrome sau Safari.',
        denied: 'Microfonul e blocat pentru site. Permite-l din setările browserului, apoi apasă din nou.',
        nomic: 'Nu găsesc niciun microfon.',
        nospeech: 'N-am auzit nimic — mai încearcă.',
        network: 'Recunoașterea vocală are nevoie de internet.',
        tapagain: 'Aici trec pe înregistrare. Apasă din nou pe microfon.',
    };

    // ─────────────── Punctuație rostită + aranjare ───────────────
    const W = '(^|\\s)';                       // început de cuvânt
    const E = '(?=$|\\s|[.,;:!?])';            // sfârșit de cuvânt (\b nu știe diacritice)
    const cmd = (words, sign) => [new RegExp(W + '(?:' + words + ')' + E, 'giu'), sign];
    const COMMANDS = [
        cmd('punct și virgulă|punct si virgula', ';'),
        cmd('două puncte|doua puncte', ':'),
        cmd('semnul întrebării|semnul intrebarii|semn de întrebare|semn de intrebare', '?'),
        cmd('semnul exclamării|semnul exclamarii|semn de exclamare|semn de exclamație', '!'),
        cmd('paragraf nou', '\n\n'),
        cmd('rând nou|rand nou|linie nouă|linie noua|la rând nou', '\n'),
        cmd('virgulă|virgula', ','),
    ];
    // „punct” e și cuvânt obișnuit: „un punct bun”, „punct de vedere”.
    let PUNCT;
    try {
        PUNCT = new RegExp(W + '(?<!(?:^|\\s)(?:un|acest|acel|alt|niciun|vreun|primul|ultimul|al|cel|fiecare|același)\\s)punct(?!\\s+(?:de vedere|culminant|forte|ochit))' + E, 'giu');
    } catch (e) {   // Safari vechi, fără lookbehind
        PUNCT = new RegExp(W + 'punct(?!\\s+(?:de vedere|culminant|forte|ochit))' + E, 'giu');
    }

    function voicePunctuation(s) {
        for (const [re, sign] of COMMANDS) s = s.replace(re, (m, pre) => (sign === '\n' || sign === '\n\n' ? sign : pre + sign));
        s = s.replace(PUNCT, (m, pre) => pre + '.');
        return s;
    }

    function tidy(s, capStart) {
        s = s.replace(/[ \t]+/g, ' ')
            .replace(/ *\n */g, '\n')
            .replace(/\s+([,.;:!?])/g, '$1')
            .replace(/([,.;:!?])(?=[^\s\d,.;:!?)"”])/gu, '$1 ')
            .replace(/([,.;:!?])\1+/g, '$1');
        s = s.replace(/([.!?]\s+|\n)(\p{Ll})/gu, (m, a, c) => a + c.toUpperCase());
        if (capStart) s = s.replace(/^(\s*)(\p{Ll})/u, (m, a, c) => a + c.toUpperCase());
        return s;
    }

    // Unde intră textul: între `before` și `after`, cu spațiile potrivite.
    function compose(before, raw, after) {
        let t = voicePunctuation(raw.trim());
        const lastCh = before.replace(/[ \t]+$/, '').slice(-1);
        t = tidy(t, !lastCh || /[.!?\n]/.test(lastCh)).replace(/^[ \t]+|[ \t]+$/g, '');
        if (!t.replace(/\s/g, '')) t = t.includes('\n') ? t : '';
        if (!t) return { value: before + after, caret: before.length };
        const startsPunct = /^[,.;:!?]/.test(t);
        let pre = before;
        if (startsPunct || /^\n/.test(t)) pre = pre.replace(/[ \t]+$/, '');
        else if (pre && !/\s$/.test(pre)) pre += ' ';
        const post = after && !/^[\s,.;:!?]/.test(after) && !/\n$/.test(t) ? ' ' : '';
        return { value: pre + t + post + after, caret: (pre + t + post).length };
    }

    // ─────────────── Stare + UI ───────────────
    let active = null;      // { ta, btn, status, before, after, kind, ... }

    function setStatus(el, text, kind) {
        if (!el) return;
        clearTimeout(el._t);
        el.textContent = text || '';
        el.className = 'dict-status' + (kind ? ' is-' + kind : '') + (text ? ' show' : '');
        if (kind === 'error' || kind === 'info') el._t = setTimeout(() => setStatus(el, ''), 7000);
    }

    function setBtn(btn, state) {
        btn.classList.toggle('is-on', state === 'on');
        btn.classList.toggle('is-busy', state === 'busy');
        btn.setAttribute('aria-pressed', state === 'on' ? 'true' : 'false');
        btn.title = state === 'on' ? 'Oprește dictarea' : 'Dictează';
    }

    function write(s, raw, done) {
        const { value, caret } = compose(s.before, raw, s.after);
        s.ta.value = value;
        s.lastValue = value;
        s.lastRaw = raw;
        try { s.ta.setSelectionRange(caret, caret); } catch (e) { /* ignorat */ }
        if (done) {
            s.selfInput = true;
            s.ta.dispatchEvent(new Event('input', { bubbles: true }));   // ciorna din journal-multi
            s.selfInput = false;
        }
    }
    // După oprire, mai pot veni rezultate finale; le scriem doar dacă n-ai
    // atins între timp câmpul (ex. l-ai salvat și s-a golit).
    const untouched = (s) => s.ta.value === s.lastValue;

    function begin(ta, btn, status, kind) {
        const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
        const s = { ta, btn, status, kind, before: ta.value.slice(0, a), after: ta.value.slice(b), lastRaw: '', lastValue: ta.value, ended: false, dead: false };
        s.onUserInput = () => { if (!s.selfInput) finish(s, true); };   // scrii tu → ne oprim
        ta.addEventListener('input', s.onUserInput);
        active = s;
        setBtn(btn, 'on');
        return s;
    }

    // abort = aruncă tot ce n-a ajuns încă în câmp; altfel oprim frumos
    function finish(s, abort) {
        if (!s || s.ended) return;
        s.ended = true;
        if (abort) s.dead = true;
        s.ta.removeEventListener('input', s.onUserInput);
        if (active === s) active = null;
        setBtn(s.btn, 'off');
        if (s.kind === 'speech') {
            try { abort ? s.rec.abort() : s.rec.stop(); } catch (e) { /* deja oprit */ }
        } else {
            s.stopRec && s.stopRec(abort);
        }
    }

    // ─────────────── 1. Web Speech API ───────────────
    function startSpeech(ta, btn, status) {
        const rec = new SR();
        rec.lang = LANG;
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        const s = begin(ta, btn, status, 'speech');
        s.rec = rec;
        let heard = false, failed = false;

        rec.onresult = (e) => {
            if (s.dead || (s.ended && !untouched(s))) return;
            let fin = '', interim = '';
            for (let i = 0; i < e.results.length; i++) {
                const r = e.results[i];
                (r.isFinal ? (fin += ' ' + r[0].transcript) : (interim += ' ' + r[0].transcript));
            }
            heard = heard || !!(fin + interim).trim();
            write(s, fin + interim, false);
        };
        rec.onerror = (e) => {
            failed = true;
            const code = e.error;
            if (code === 'aborted') return;
            if (code === 'no-speech') { setStatus(status, MSG.nospeech, 'info'); return; }
            if (code === 'audio-capture') { setStatus(status, MSG.nomic, 'error'); return; }
            if (code === 'not-allowed') {
                setStatus(status, window.isSecureContext ? MSG.denied : MSG.insecure, 'error');
                return;
            }
            // network / service-not-allowed / language-not-supported: browserul
            // are API-ul dar nu și serviciul (Chromium pe Pi, iPhone ca aplicație).
            if (canRecord()) {
                rememberMode('record');
                if (!heard) { s.fallback = true; return; }
            }
            setStatus(status, code === 'network' ? MSG.network : MSG.unsupported, 'error');
        };
        rec.onend = () => {
            // pauză lungă, oprire din buton sau de către browser
            if (!s.dead && heard && untouched(s)) write(s, s.lastRaw, true);
            finish(s, false);
            if (!failed) setStatus(status, '');
            if (s.fallback) startRecord(ta, btn, status, true);
        };
        rec.onstart = () => setStatus(status, 'Ascult… vorbește liber', 'live');

        try { rec.start(); } catch (e) { finish(s, true); setStatus(status, MSG.unsupported, 'error'); }
    }

    // ─────────────── 2. Înregistrare → server ───────────────
    const SILENCE_RMS = 0.012, SPEECH_RMS = 0.03;
    const SILENCE_STOP_MS = 2600, NO_SPEECH_MS = 9000, MAX_MS = 3 * 60 * 1000;

    async function startRecord(ta, btn, status, auto) {
        if (!canRecord()) {
            setStatus(status, window.isSecureContext ? MSG.unsupported : MSG.insecure, 'error');
            return;
        }
        const s = begin(ta, btn, status, 'record');
        setStatus(status, 'Pornesc microfonul…', 'live');
        let stream, ctx;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            ctx = new AC();
            if (ctx.state !== 'running') await ctx.resume();
        } catch (e) {
            stream && stream.getTracks().forEach((t) => t.stop());
            ctx && ctx.close();
            finish(s, true);
            const n = e && e.name;
            setStatus(status, n === 'NotAllowedError' || n === 'SecurityError' ? MSG.denied
                : n === 'NotFoundError' ? MSG.nomic : MSG.unsupported, 'error');
            return;
        }
        if (s.ended) { stream.getTracks().forEach((t) => t.stop()); ctx.close(); setStatus(status, ''); return; }
        if (ctx.state !== 'running') {
            // iPhone: sunetul pornește doar dintr-o atingere directă
            stream.getTracks().forEach((t) => t.stop()); ctx.close();
            finish(s, true);
            setStatus(status, auto ? MSG.tapagain : MSG.unsupported, auto ? 'info' : 'error');
            return;
        }

        const rate = ctx.sampleRate;
        const src = ctx.createMediaStreamSource(stream);
        const node = ctx.createScriptProcessor(4096, 1, 1);
        const chunks = [];
        let total = 0, spoke = false, quietMs = 0, lastSec = -1;
        const chunkMs = 4096 / rate * 1000;

        node.onaudioprocess = (ev) => {
            if (s.ended) return;
            const data = ev.inputBuffer.getChannelData(0);
            chunks.push(new Float32Array(data));
            total += data.length;
            let sum = 0;
            for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i];
            const rms = Math.sqrt(sum / (data.length / 4));
            if (rms > SPEECH_RMS) spoke = true;
            quietMs = rms < SILENCE_RMS ? quietMs + chunkMs : 0;
            const ms = total / rate * 1000;
            const sec = Math.floor(ms / 1000);
            if (sec !== lastSec) {
                lastSec = sec;
                setStatus(status, `Ascult · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} — textul apare când te oprești`, 'live');
            }
            if ((spoke && quietMs >= SILENCE_STOP_MS) || (!spoke && ms >= NO_SPEECH_MS) || ms >= MAX_MS) finish(s, false);
        };
        src.connect(node);
        node.connect(ctx.destination);   // fără asta, Chrome nu cheamă onaudioprocess (ieșirea e liniște)

        s.stopRec = (abort) => {
            node.onaudioprocess = null;
            try { src.disconnect(); node.disconnect(); } catch (e) { /* ok */ }
            stream.getTracks().forEach((t) => t.stop());
            ctx.close();
            if (abort) { setStatus(status, ''); return; }
            if (!spoke) { setStatus(status, MSG.nospeech, 'info'); return; }
            send(s, encodeWav(chunks, total, rate));
        };
    }

    async function send(s, wav) {
        setBtn(s.btn, 'busy');
        setStatus(s.status, 'Transcriu…', 'live');
        // Între timp poți scrie: textul intră unde era cursorul la pornire,
        // calculat pe ce e în câmp atunci când vine răspunsul.
        const fd = new FormData();
        fd.append('audio', wav, 'dictare.wav');
        try {
            const r = await fetch('/api/journal/transcribe?lang=' + LANG, { method: 'POST', body: fd });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || d.status !== 'ok') throw new Error(d.message || 'Serverul n-a putut transcrie.');
            if (!d.text) { setStatus(s.status, MSG.nospeech, 'info'); return; }
            const cur = s.ta.value;
            // dacă n-ai atins textul între timp, inserăm exact la cursor; altfel la final
            if (cur !== s.before + s.after) { s.before = cur; s.after = ''; }
            write(s, d.text, true);
            setStatus(s.status, '');
        } catch (e) {
            setStatus(s.status, e.message === 'Failed to fetch' ? 'Nu ajung la Chronos.' : e.message, 'error');
        } finally {
            setBtn(s.btn, 'off');
        }
    }

    // PCM 16 kHz mono, 16 biți — merge și la Gemini, și la Google Speech.
    function encodeWav(chunks, total, rate) {
        const OUT = 16000, ratio = rate / OUT, n = Math.floor(total / ratio);
        const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
        const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
        str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, OUT, true); v.setUint32(28, OUT * 2, true); v.setUint16(32, 2, true);
        v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
        const all = new Float32Array(total);
        let off = 0;
        for (const c of chunks) { all.set(c, off); off += c.length; }
        for (let i = 0; i < n; i++) {
            // medie pe fereastră = filtru trece-jos simplu înainte de decimare
            const a = Math.floor(i * ratio), b = Math.min(total, Math.floor((i + 1) * ratio));
            let sum = 0;
            for (let j = a; j < b; j++) sum += all[j];
            const x = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
            v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
        }
        return new Blob([buf], { type: 'audio/wav' });
    }

    // ─────────────── Legare ───────────────
    function toggle(btn) {
        const ta = document.getElementById(btn.dataset.dictate);
        const status = document.getElementById(btn.dataset.dictateStatus);
        if (!ta || btn.classList.contains('is-busy')) return;
        if (active && active.ta === ta) { finish(active, false); return; }
        if (active) finish(active, true);
        setStatus(status, '');
        if (!SR && !canRecord()) {
            setStatus(status, window.isSecureContext ? MSG.unsupported : MSG.insecure, 'error');
            return;
        }
        useSpeech() ? startSpeech(ta, btn, status) : startRecord(ta, btn, status, false);
    }

    function init() {
        const btns = document.querySelectorAll('[data-dictate]');
        if (!btns.length) return;
        // Browser fără nicio cale (sigur, dar fără API): butonul n-ar face nimic.
        if (!SR && window.isSecureContext && !canRecord()) { btns.forEach((b) => b.hidden = true); return; }
        btns.forEach((b) => b.addEventListener('click', () => toggle(b)));
        // Salvezi / schimbi modul cât dictezi: textul rămâne cum îl vezi.
        document.addEventListener('click', (e) => {
            if (active && !e.target.closest('[data-dictate]') && e.target.closest('#submitEntryBtn, #jmSaveBtn, .jm-mode-btn')) finish(active, false);
        }, true);
        document.addEventListener('visibilitychange', () => { if (document.hidden && active) finish(active, false); });
    }

    window.ChronosDictation = { compose, voicePunctuation };   // pentru test din consolă
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
