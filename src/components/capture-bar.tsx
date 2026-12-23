"use client";

import { ArrowUp } from "lucide-react";
import { MicIcon } from "@/components/icons";
import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { capture } from "@/lib/capture/outbox";
import type { CaptureRequest, CaptureSource } from "@/lib/capture/types";
import { useVoice } from "@/lib/capture/voice";
import { cx } from "./ui";
import { VoiceOverlay } from "./voice-overlay";

// Odak yazı alanında kalsın: düğmelere dokununca klavye kapanıp açılmasın
const keepFocus = (e: PointerEvent) => e.preventDefault();

/** Tek satırlık akıllı kayıt: yaz ya da söyle, gerisini sunucu çözer. Önizleme ve onay yok. */
export function CaptureBar({
  autoFocus,
  onSubmitted,
  override,
  inputRef,
  className,
}: {
  autoFocus?: boolean;
  onSubmitted?: () => void;
  override?: CaptureRequest["override"];
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? ownRef;
  // Mikrofona basılmadan önce yazılmış olan metin korunur
  const typed = useRef("");
  // Metin dikteden geldiyse düzeltilse de kaynak "voice" kalır; alan boşalınca sıfırlanır
  const source = useRef<CaptureSource>("app");
  const [dictating, setDictating] = useState(false);
  const refocus = useRef(false);
  const voice = useVoice();

  useLayoutEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true });
  }, [autoFocus, ref]);

  // Dinleme penceresi kapandıktan sonra yazı alanına dön (açıkken dışarısı odaklanamaz)
  useLayoutEffect(() => {
    const el = ref.current;
    if (dictating || !refocus.current || !el) return;
    refocus.current = false;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollLeft = el.scrollWidth;
  }, [dictating, ref]);

  function submit(value: string) {
    const t = value.trim();
    if (!t) return;
    capture(t, { source: source.current, override: override && Object.keys(override).length ? override : undefined });
    source.current = "app";
    setText("");
    setHint("");
    onSubmitted?.();
  }

  function mic() {
    if (!voice.supported) {
      ref.current?.focus();
      setHint("Klavyedeki mikrofonu kullanabilirsin");
      return;
    }
    typed.current = text.trim();
    setHint("");
    setDictating(true);
    voice.start();
  }

  function close() {
    refocus.current = true;
    setDictating(false);
  }

  // Bitir: metni hemen kaydetme, göz atılsın diye alana koy
  async function finish() {
    const spoken = await voice.finish();
    if (spoken) {
      source.current = "voice";
      setText([typed.current, spoken].filter(Boolean).join(" ").slice(0, 2000));
    }
    close();
  }

  // Dikte sırasında alan değiştirilmediği için yazılmış olan metin olduğu gibi durur
  function cancel() {
    voice.cancel();
    close();
  }

  return (
    <>
      <form
        className={className}
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <div className="flex items-center gap-2">
          <input
            ref={ref}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (!e.target.value) source.current = "app";
              if (hint) setHint("");
            }}
            onKeyDown={(e) => e.key === "Enter" && e.nativeEvent.isComposing && e.preventDefault()}
            placeholder="Ne yapman gerekiyor?"
            aria-label="Ne yapman gerekiyor?"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={2000}
            className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3.5 text-base! text-text caret-accent-text placeholder:text-faint transition-colors focus:border-accent-text focus:outline-none"
          />
          <button
            type="button"
            onPointerDown={keepFocus}
            onClick={mic}
            aria-label="Sesle ekle"
            aria-haspopup="dialog"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <MicIcon className="size-5" />
          </button>
          <button
            type="submit"
            onPointerDown={keepFocus}
            disabled={!text.trim()}
            aria-label="Gönder"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-[opacity,transform] duration-200 ease-(--spring) active:scale-90 disabled:scale-90 disabled:opacity-40"
          >
            <ArrowUp className="size-5" strokeWidth={2.4} />
          </button>
        </div>
        <p role="status" className={cx("px-1 text-xs text-muted", hint && "pt-2")}>
          {hint}
        </p>
      </form>
      {dictating && (
        <VoiceOverlay
          status={voice.status}
          final={voice.final}
          interim={voice.interim}
          message={voice.message}
          level={voice.level}
          onFinish={finish}
          onCancel={cancel}
          onResume={voice.start}
        />
      )}
    </>
  );
}
