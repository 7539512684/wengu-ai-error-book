import { onBeforeUnmount, ref, type Ref } from 'vue';
import { lang, t } from './state';

type Alternative = { transcript: string };
type Result = { 0?: Alternative; isFinal: boolean };
type Results = { length: number; [index: number]: Result };
type ResultEvent = { results: Results };
type ErrorEvent = { error: string };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: ResultEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;
type Target = {
  element: Ref<HTMLTextAreaElement | undefined>;
  getText: () => string;
  setText: (value: string) => void;
};

const word = (char: string | undefined) => !!char && /[A-Za-z0-9]/.test(char);

// Join existing text with live speech without gluing English words together.
function compose(prefix: string, spoken: string, suffix: string) {
  if (!spoken) return { text: prefix + suffix, end: prefix.length };
  let left = prefix,
    right = suffix,
    words = spoken;
  if (left.endsWith(' ') && words.startsWith(' ')) words = words.slice(1);
  else if (word(left.at(-1)) && word(words[0])) left += ' ';
  if (right.startsWith(' ') && words.endsWith(' ')) words = words.slice(0, -1);
  else if (word(right[0]) && word(words.at(-1))) right = ' ' + right;
  return { text: left + words + right, end: left.length + words.length };
}

function recognitionCtor(): RecognitionCtor | null {
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return scope.SpeechRecognition || scope.webkitSpeechRecognition || null;
}

function failure(code: string) {
  if (code === 'not-allowed' || code === 'service-not-allowed') return t.value.voiceDenied;
  if (code === 'audio-capture') return t.value.voiceNoMic;
  if (code === 'network') return t.value.voiceNetwork;
  if (code === 'no-speech') return t.value.voiceNoSpeech;
  if (code === 'language-not-supported') return t.value.voiceUnsupported;
  return t.value.voiceFailed;
}

export function useDictation(target: Target) {
  const listening = ref(false);
  const error = ref('');
  let active: Recognition | null = null;
  let session: { prefix: string; suffix: string; final: string; interim: string; end: number } | null =
    null;
  let hasCursor = false;
  let cursor = 0;

  function rememberCursor() {
    if (listening.value) return;
    const el = target.element.value;
    if (!el) return;
    hasCursor = true;
    cursor = el.selectionStart ?? el.value.length;
  }

  function apply() {
    if (!session) return;
    const spoken = session.final + session.interim;
    const next = compose(session.prefix, spoken, session.suffix);
    session.end = next.end;
    target.setText(next.text);
  }

  function finish() {
    if (session) {
      cursor = session.end;
      hasCursor = true;
      session = null;
    }
    listening.value = false;
  }

  function start() {
    if (listening.value) return;
    error.value = '';
    const Ctor = recognitionCtor();
    if (!Ctor) {
      error.value = t.value.voiceUnsupported;
      return;
    }
    if (active) {
      const old = active;
      active = null;
      try {
        old.abort();
      } catch {
        // The previous session has already ended.
      }
    }
    const total = target.getText().length;
    const at = hasCursor ? Math.min(Math.max(cursor, 0), total) : total;
    const base = target.getText();
    session = { prefix: base.slice(0, at), suffix: base.slice(at), final: '', interim: '', end: at };
    const rec = new Ctor();
    active = rec;
    rec.lang = lang.value === 'en' ? 'en-US' : 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => {
      if (active === rec) listening.value = true;
    };
    rec.onresult = (event) => {
      if (active !== rec || !session) return;
      // Rebuild from the full result list so interim/final updates stay idempotent.
      let final = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? '';
        if (result.isFinal) final += transcript;
        else interim += transcript;
      }
      session.final = final;
      session.interim = interim;
      apply();
    };
    rec.onerror = (event) => {
      if (active !== rec || event.error === 'aborted') return;
      error.value = failure(event.error);
      listening.value = false;
    };
    rec.onend = () => {
      if (active !== rec) return;
      active = null;
      finish();
    };
    listening.value = true;
    try {
      rec.start();
    } catch {
      if (active === rec) active = null;
      finish();
      error.value = t.value.voiceFailed;
    }
  }

  function stop() {
    if (!active) {
      listening.value = false;
      return;
    }
    listening.value = false;
    try {
      active.stop();
    } catch {
      active = null;
      finish();
    }
  }

  function abort() {
    if (active) {
      const rec = active;
      active = null;
      listening.value = false;
      try {
        rec.abort();
      } catch {
        // The browser already closed this recognition session.
      }
    }
    session = null;
  }

  onBeforeUnmount(abort);

  return {
    listening,
    error,
    toggle: () => (listening.value ? stop() : start()),
    stop,
    rememberCursor,
  };
}
