"use client";

// Tarayıcının konuşma tanıması (Türkçe). Desteklenmiyorsa arayüz klavye mikrofonuna yönlendirir.
// Dinleme yalnızca kullanıcı bitirince biter: iOS/Safari tanımayı sessizlikte ya da yaklaşık bir
// dakikada kendisi kapatır, o zaman oturum fark ettirmeden yeniden açılır ve metin korunur.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onsoundstart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

// ---------- Metin birleştirme ----------

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const key = (s: string) => clean(s.toLocaleLowerCase("tr-TR").replace(/[.,!?;:…]/g, ""));
/** `longer`, `shorter` ile aynı mı ya da onun kelime sınırından devamı mı? */
const continues = (longer: string, shorter: string) => longer === shorter || longer.startsWith(`${shorter} `);

export const joinText = (...parts: string[]) => clean(parts.join(" "));

/**
 * Tek bir tanıma oturumunun parçalarını birleştirir. iOS (ve Android Chrome) aynı kesin sonucu yineleyebilir
 * ya da her parçada o ana kadarki cümlenin tamamını verebilir; bunlar bir kez sayılır.
 * Yalnızca oturum içinde uygulanır: oturumlar arasında aynı sözü tekrar söylemek gerçek tekrardır.
 */
export function mergeSegments(segments: string[]): string {
  const parts: string[] = [];
  for (const raw of segments) {
    const segment = clean(raw);
    const k = key(segment);
    if (!k) continue;
    if (parts.length && continues(k, key(parts.join(" ")))) parts.length = 0;
    else if (parts.length && continues(k, key(parts[parts.length - 1]))) parts.pop();
    parts.push(segment);
  }
  return parts.join(" ");
}

// ---------- Dinleme döngüsü ----------

export type VoiceStatus = "idle" | "listening" | "stopped";
export type VoiceSnapshot = { status: VoiceStatus; final: string; interim: string; message: string };

const IDLE: VoiceSnapshot = { status: "idle", final: "", interim: "", message: "" };

const NO_PERMISSION = "Mikrofon izni yok. Tarayıcı ayarlarından izin verebilirsin.";
const NOT_UNDERSTOOD = "Ses anlaşılamadı. Tekrar dene ya da yaz.";
const NO_START = "Mikrofon başlatılamadı.";
const PAUSED = "Dinleme duraklatıldı.";

// Bunlar dışındaki hatalar ('no-speech', 'aborted' gibi) oturumu yalnızca yeniden açtırır
const FATAL: Record<string, string> = {
  "not-allowed": NO_PERMISSION,
  "service-not-allowed": NO_PERMISSION,
  "audio-capture": NO_START,
  "language-not-supported": NO_START,
  network: NOT_UNDERSTOOD,
};

const QUICK_MS = 1500; // bundan kısa süren ve metin getirmeyen oturum başarısız sayılır
const MAX_FAILURES = 5;
const RESTART_MS = 100;
const FINISH_MS = 1000;

/** React'ten bağımsız dinleme döngüsü. `start` kullanıcı dokunuşunun içinde eşzamanlı çağrılmalı. */
export function createDictation(
  ctor: () => (new () => Recognition) | undefined,
  { onChange, onActivity }: { onChange: (s: VoiceSnapshot) => void; onActivity?: (energy: number) => void },
) {
  let rec: Recognition | null = null;
  let status: VoiceStatus = "idle";
  let message = "";
  let kept = ""; // kapanan oturumlardan biriken metin
  let heard = ""; // açık oturumun tamamı (geçici sonuçlar dahil)
  let settled = ""; // açık oturumun kesinleşen kısmı
  let failures = 0;
  let startedAt = 0;
  let restart: ReturnType<typeof setTimeout> | undefined;
  let ending: { promise: Promise<string>; resolve: (text: string) => void; timer: ReturnType<typeof setTimeout> } | null = null;

  function emit() {
    const full = joinText(kept, heard);
    const fixed = joinText(kept, settled);
    const final = full.startsWith(fixed) ? fixed : "";
    onChange({ status, message, final, interim: full.slice(final.length).trim() });
  }

  function commit() {
    kept = joinText(kept, heard);
    heard = settled = "";
  }

  function detach() {
    const r = rec;
    if (!r) return;
    rec = null;
    r.onresult = r.onerror = r.onend = null;
    r.onsoundstart = r.onspeechstart = r.onspeechend = null;
    try {
      r.abort();
    } catch {
      // zaten kapalı
    }
  }

  /** Oturumu kapatıp biriken metni teslim eder. */
  function close(): string {
    detach();
    commit();
    const text = kept;
    kept = message = "";
    status = "idle";
    emit();
    return text;
  }

  function settle() {
    const e = ending;
    if (!e) return;
    ending = null;
    clearTimeout(e.timer);
    e.resolve(close());
  }

  /** Dinlemeyi bırakır ama metni tutar: kullanıcı devam edebilir ya da kaydedebilir. */
  function halt(reason: string) {
    clearTimeout(restart);
    detach();
    commit();
    status = "stopped";
    message = reason;
    emit();
  }

  function retry(failed: boolean, reason: string) {
    failures = failed ? failures + 1 : 0;
    if (failures >= MAX_FAILURES) return halt(reason);
    // Art arda başarısızlıkta beklemeyi katla: sıkı döngüye girilmez
    restart = setTimeout(open, failures ? RESTART_MS * 2 ** failures : RESTART_MS);
  }

  function open() {
    const Ctor = ctor();
    if (!Ctor) return halt(NO_START);
    let r: Recognition;
    try {
      r = new Ctor();
      r.lang = "tr-TR";
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        const results = Array.from(e.results);
        const next = mergeSegments(results.map((x) => x[0].transcript));
        settled = mergeSegments(results.filter((x) => x.isFinal).map((x) => x[0].transcript));
        if (next !== heard) onActivity?.(0.8);
        heard = next;
        if (next) failures = 0;
        emit();
      };
      r.onerror = (e) => {
        const reason = FATAL[e.error];
        if (!reason) return;
        if (ending) settle();
        else halt(reason);
      };
      r.onend = () => {
        if (rec !== r) return;
        const silent = !heard;
        rec = null;
        commit();
        if (ending) return settle();
        emit();
        retry(silent && Date.now() - startedAt < QUICK_MS, "Dinleme sürdürülemedi.");
      };
      r.onsoundstart = () => onActivity?.(0.35);
      r.onspeechstart = () => onActivity?.(0.6);
      r.onspeechend = () => onActivity?.(0);
      startedAt = Date.now();
      rec = r;
      r.start();
    } catch {
      detach();
      retry(true, NO_START);
    }
  }

  return {
    /** Yeni dinleme başlatır; duraklatılmışsa biriken metnin üstüne devam eder. */
    start() {
      if (status === "listening" || ending) return;
      failures = 0;
      message = "";
      status = "listening";
      emit();
      open();
    },
    /** Kullanıcı bitirdi: son sonucu en çok bir saniye bekleyip metni döndürür. */
    finish(): Promise<string> {
      if (ending) return ending.promise;
      if (status === "idle") return Promise.resolve("");
      clearTimeout(restart);
      if (!rec) return Promise.resolve(close());
      let resolve!: (text: string) => void;
      const promise = new Promise<string>((r) => (resolve = r));
      ending = { promise, resolve, timer: setTimeout(settle, FINISH_MS) };
      try {
        rec.stop();
      } catch {
        settle();
      }
      return promise;
    },
    /** Her şeyi at. */
    cancel() {
      clearTimeout(restart);
      detach();
      kept = heard = settled = message = "";
      status = "idle";
      const e = ending;
      ending = null;
      if (e) {
        clearTimeout(e.timer);
        e.resolve("");
      }
      emit();
    },
    pause() {
      if (ending) settle();
      else if (status === "listening") halt(PAUSED);
    },
  };
}

// ---------- Ses düzeyi (yalnızca görsel) ----------

type Meter = { read: () => number; close: () => void };

/**
 * Gerçek ses düzeyi için ikinci bir mikrofon akışı açar. iOS Safari'de bu, süren konuşma tanımayı
 * susturabiliyor ya da öldürebiliyor; Android Chrome'da da aynı çakışma görülebiliyor. Bu yüzden telefonlarda
 * hiç denenmez: nokta yalnızca tanıma olaylarına göre hareket eder, yani gerçek ses şiddetini göstermez.
 * Açılamazsa sessizce vazgeçilir; yazıya dökme buna hiçbir zaman bağlı değildir.
 */
async function openMeter(): Promise<Meter | null> {
  const ua = navigator.userAgent;
  const phone = /iPad|iPhone|iPod|Android/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (phone || !navigator.mediaDevices?.getUserMedia) return null;
  let stream: MediaStream | undefined;
  let audio: AudioContext | undefined;
  const close = () => {
    stream?.getTracks().forEach((t) => t.stop());
    void audio?.close().catch(() => {});
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audio = new AudioContext();
    void audio.resume().catch(() => {});
    const analyser = audio.createAnalyser();
    analyser.fftSize = 512;
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    return {
      read: () => {
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
        return Math.min(1, Math.max(0, (rms - 0.01) * 8));
      },
      close,
    };
  } catch {
    close();
    return null;
  }
}

function createEngine(onChange: (s: VoiceSnapshot) => void) {
  let energy = 0;
  let at = 0;
  let meter: Meter | null = null;
  // Tanıma hareketinden gelen enerji; yeni olay gelmedikçe söner
  const activity = () => energy * Math.exp(-(performance.now() - at) / 450);
  const dictation = createDictation(getCtor, {
    onChange,
    onActivity: (v) => {
      energy = v ? Math.max(v, activity()) : activity() / 2;
      at = performance.now();
    },
  });
  return {
    dictation,
    setMeter(next: Meter | null) {
      meter?.close();
      meter = next;
    },
    /** 0–1 arası anlık düzey */
    level: () => (meter ? Math.max(meter.read(), activity() * 0.5) : activity()),
  };
}

const noop = () => () => {};

export function useVoice() {
  const supported = useSyncExternalStore(noop, () => Boolean(getCtor()), () => false);
  const [snapshot, setSnapshot] = useState(IDLE);
  const [engine] = useState(() => createEngine(setSnapshot));
  const listening = snapshot.status === "listening";

  // Bileşen kapanırken sessizce bırak
  useEffect(() => () => engine.dictation.cancel(), [engine]);

  // Sayfa gizlenince dur, metni koru
  useEffect(() => {
    const hide = () => document.hidden && engine.dictation.pause();
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [engine]);

  useEffect(() => {
    if (!listening) return;
    let closed = false;
    void openMeter().then((m) => (closed ? m?.close() : engine.setMeter(m)));
    return () => {
      closed = true;
      engine.setMeter(null);
    };
  }, [engine, listening]);

  const start = useCallback(() => engine.dictation.start(), [engine]);
  const finish = useCallback(() => engine.dictation.finish(), [engine]);
  const cancel = useCallback(() => engine.dictation.cancel(), [engine]);

  return { ...snapshot, supported, start, finish, cancel, level: engine.level };
}
