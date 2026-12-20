import { onScopeDispose, ref } from 'vue';

// Minimal shape of the Web Speech API. The DOM lib ships no types for it, so keep a local contract.
interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
  length: number;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
interface RecognitionErrorEvent {
  error: string;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function constructor(): RecognitionConstructor | undefined {
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition || scope.webkitSpeechRecognition;
}

export type SpeechFailure = '' | 'denied' | 'failed';

// Joins dictated text to existing input without inserting a space between CJK characters.
export function joinSpeech(base: string, addition: string) {
  if (!base) return addition;
  return /[A-Za-z0-9]$/.test(base) && /^[A-Za-z0-9]/.test(addition) ? base + ' ' + addition : base + addition;
}

/**
 * Dictation for a single field. Only final results are delivered, so the caller never has to
 * reconcile interim text. Browsers without the API report `supported === false` and the caller
 * hides the control instead of showing a button that cannot work.
 */
export function useSpeech(lang: () => string, onText: (text: string) => void) {
  const supported = ref(!!constructor());
  const listening = ref(false);
  const failure = ref<SpeechFailure>('');
  let recognition: Recognition | undefined;

  function release() {
    listening.value = false;
    const current = recognition;
    recognition = undefined;
    if (!current) return;
    current.onresult = current.onerror = current.onend = null;
    try {
      current.abort();
    } catch {
      /* Already stopped. */
    }
  }

  function stop() {
    if (!recognition) {
      listening.value = false;
      return;
    }
    try {
      recognition.stop();
    } catch {
      listening.value = false;
    }
  }

  function start() {
    failure.value = '';
    if (listening.value) return;
    const Ctor = constructor();
    if (!Ctor) {
      supported.value = false;
      return;
    }
    try {
      const instance = (recognition = new Ctor());
      instance.lang = lang() === 'en' ? 'en-US' : 'zh-CN';
      instance.continuous = true;
      instance.interimResults = false;
      instance.maxAlternatives = 1;
      instance.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result?.[0]?.transcript?.trim();
          if (result?.isFinal && text) onText(text);
        }
      };
      instance.onerror = (event) => {
        // Silence is not an error the student can act on; keep the button ready for another take.
        if (event.error === 'no-speech' || event.error === 'aborted') {
          listening.value = false;
          return;
        }
        failure.value = event.error === 'not-allowed' || event.error === 'service-not-allowed' ? 'denied' : 'failed';
        listening.value = false;
      };
      instance.onend = () => {
        listening.value = false;
        if (recognition === instance) recognition = undefined;
      };
      instance.start();
      listening.value = true;
    } catch {
      failure.value = 'failed';
      listening.value = false;
      recognition = undefined;
    }
  }

  onScopeDispose(release);

  return { supported, listening, failure, start, stop, release };
}
