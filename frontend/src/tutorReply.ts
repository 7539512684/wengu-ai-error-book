import { ref } from 'vue';
import type { Message } from './model';
import { request } from './state';

export async function askTutor(
  id: string,
  input: { version: number; message: string; lang: string },
  signal: AbortSignal,
  append: (text: string) => void,
): Promise<Message> {
  const response = await request(
    '/tutor/' + encodeURIComponent(id) + '/chat',
    'POST',
    { ...input, stream: true },
    signal,
  );
  // Local equations and older servers still return a single JSON response.
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) return response.json();
  if (!response.body) throw Error('aiError');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? '\n' : value;
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.error) throw Error(event.error);
        if (typeof event.delta === 'string') append(event.delta);
        if (event.done?.role === 'assistant' && event.done.content) return event.done;
      }
      if (done) throw Error('replyInterrupted');
    }
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError) throw Error('replyInterrupted');
    throw error;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

// Match the reading pace, not the arrival time of a network packet. Never
// catch up in one frame after a slow request or a background tab.
export function createReplyPlayer(signal: AbortSignal) {
  const visible = ref('');
  const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  let source = '',
    ended = false,
    fast = false;
  let timer: number | undefined;
  let resolve: (() => void) | undefined;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    resolve?.();
    resolve = undefined;
  }
  signal.addEventListener('abort', cancel, { once: true });

  function next() {
    timer = undefined;
    if (signal.aborted) return;
    const i = visible.value.length;
    if (fast || i >= source.length) {
      visible.value = source;
      if (ended) cancel();
      return;
    }
    // Wait for the closing delimiter so a fraction never appears as raw LaTeX.
    let unit = '';
    if (source[i] === '$') {
      const delimiter = source.startsWith('$$', i) ? '$$' : '$';
      const close = source.indexOf(delimiter, i + delimiter.length);
      if (close === -1 && !ended) return;
      if (close !== -1) unit = source.slice(i, close + delimiter.length);
    }
    if (!unit) unit = graphemes.segment(source.slice(i, i + 96)).containing(0)!.segment;
    visible.value += unit;
    const delay = /[。？！!?\n]/.test(unit)
      ? 96
      : /[，、；,;]/.test(unit)
        ? 55
        : source.length - i > 120
          ? 18
          : 29;
    timer = window.setTimeout(next, delay);
  }
  function append(delta: string) {
    source += delta;
    if (timer == null) next();
  }
  function finish(full: string) {
    ended = true;
    if (!full.startsWith(visible.value)) visible.value = '';
    source = full;
    if (signal.aborted) return Promise.resolve();
    return new Promise<void>((done) => {
      resolve = done;
      if (timer == null) next();
    });
  }
  function skip() {
    fast = true;
    visible.value = source;
    if (ended) cancel();
  }
  function reset() {
    cancel();
    source = visible.value = '';
    ended = fast = false;
  }
  return { visible, append, finish, skip, reset };
}
