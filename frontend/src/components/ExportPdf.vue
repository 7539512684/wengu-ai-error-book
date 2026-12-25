<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Printer } from 'lucide-vue-next';
import Modal from '../Modal.vue';
import Content from '../Content.vue';
import SolutionSteps from './SolutionSteps.vue';
import type { Note } from '../model';
import { causeName, lang, notify, subjectName } from '../state';

const props = defineProps<{ notes: Note[]; title: string }>();
const emit = defineEmits<{ close: []; exported: [] }>();

const zh = computed(() => lang.value === 'zh');
const sheet = ref<HTMLElement>();
const printing = ref(false);

function stored(key: string, fallback: boolean) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === '1';
  } catch {
    return fallback;
  }
}
function remember(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // The export still works when browser storage is unavailable.
  }
}

const showAnswer = ref(stored('wengu-export-answer', true));
const showAnalysis = ref(stored('wengu-export-analysis', true));
const showImage = ref(stored('wengu-export-image', true));
watch(showAnswer, (value) => remember('wengu-export-answer', value));
watch(showAnalysis, (value) => remember('wengu-export-analysis', value));
watch(showImage, (value) => remember('wengu-export-image', value));

const hasImages = computed(() => props.notes.some((note) => !!note.originalImageUrl));
const dateLabel = computed(() =>
  new Intl.DateTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en-US', { dateStyle: 'long' }).format(
    new Date(),
  ),
);
const countLabel = computed(() =>
  zh.value
    ? `共 ${props.notes.length} 道错题`
    : `${props.notes.length} ${props.notes.length === 1 ? 'note' : 'notes'}`,
);
const hasCorrection = (note: Note) =>
  !!(
    note.wrongAnswerText?.trim() ||
    note.answerText?.trim() ||
    note.mistakeAnalysis?.trim() ||
    note.userNotes?.trim()
  );

const PRINT_RULES = `
  @page { size: A4; margin: 15mm 14mm; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .wg { min-height: 0 !important; background: #fff !important; }
  .wg .export-sheet {
    width: auto !important;
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }
  .wg .export-sheet .export-item { break-inside: avoid; page-break-inside: avoid; }
  .wg .export-sheet .export-image { max-height: 110mm; break-inside: avoid; }
  .wg .export-sheet .export-doc-head { break-after: avoid; }
  @media screen {
    body { background: #e9e8e2 !important; padding: 28px 18px; }
    .wg { max-width: 794px; margin: 0 auto; }
    .wg .export-sheet { background: #fff; padding: 38px 42px; box-shadow: 0 8px 28px #0002; }
  }
`;

function waitForImages(doc: Document) {
  const images = Array.from(doc.images);
  return Promise.all(
    images.map(async (img) => {
      if (!img.complete) {
        await withTimeout(
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          }),
        );
      }
      await withTimeout(img.decode().catch(() => undefined));
    }),
  );
}

function withTimeout<T>(promise: Promise<T>, ms = 3000) {
  return Promise.race([
    promise.catch(() => undefined),
    new Promise<undefined>((resolve) => {
      setTimeout(resolve, ms);
    }),
  ]);
}

async function exportPdf() {
  if (!sheet.value || printing.value) return;
  printing.value = true;
  // Open synchronously while the click still counts as user activation.
  const win = window.open('', '_blank', 'popup=yes,width=920,height=1100');
  if (!win) {
    printing.value = false;
    notify(
      zh.value
        ? '浏览器拦截了打印窗口，请允许弹出窗口后重试'
        : 'The browser blocked the print window. Allow pop-ups and try again.',
    );
    return;
  }
  try {
    await waitForImages(document);
    await withTimeout(document.fonts.ready);

    // Inline every stylesheet: popup stylesheet requests can stall or be dropped
    // in some browsers, while inline rules (with absolute font/image URLs) are
    // guaranteed to be ready before printing.
    const styles = Array.from(document.styleSheets)
      .map((style) => {
        try {
          return Array.from(style.cssRules, (rule) => rule.cssText).join('\n');
        } catch {
          return '';
        }
      })
      .join('\n');
    const baseUrl = new URL('./', location.href).href;
    const html = `<!doctype html>
<html lang="${zh.value ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(props.title)}</title>
<base href="${escapeHtml(baseUrl)}">
<style>${styles}</style>
<style>${PRINT_RULES}</style>
</head>
<body><main class="wg"><div class="export-sheet">${sheet.value.innerHTML}</div></main></body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
    await new Promise<void>((resolve) => {
      if (win.document.readyState === 'complete') resolve();
      else win.addEventListener('load', () => resolve(), { once: true });
    });
    await withTimeout(win.document.fonts.ready);
    await waitForImages(win.document);
    win.document.title = `${props.title} · ${dateLabel.value}`;
    win.focus();
    win.print();
    emit('exported');
  } catch (error) {
    notify(
      zh.value
        ? '导出失败，请重试'
        : 'Export failed. Please try again.',
    );
    // eslint-disable-next-line no-console
    console.error(error);
  } finally {
    printing.value = false;
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}

function close() {
  if (!printing.value) emit('close');
}
</script>

<template>
  <Modal
    class="export-dialog"
    :title="zh ? '导出错题 PDF' : 'Export notes to PDF'"
    :busy="printing"
    @close="close"
  >
    <div class="export-options row wrap">
      <label class="export-option">
        <input v-model="showAnswer" type="checkbox" />
        <span>{{ zh ? '答案与错因' : 'Answers & mistakes' }}</span>
      </label>
      <label class="export-option">
        <input v-model="showAnalysis" type="checkbox" />
        <span>{{ zh ? '解析' : 'Analysis' }}</span>
      </label>
      <label v-if="hasImages" class="export-option">
        <input v-model="showImage" type="checkbox" />
        <span>{{ zh ? '原题图片' : 'Question images' }}</span>
      </label>
    </div>
    <p class="export-hint">
      {{
        zh
          ? '点击「打印 / 保存为 PDF」后，在浏览器打印窗口中选择「另存为 PDF」即可。'
          : 'Click “Print / Save as PDF”, then choose “Save as PDF” in the browser print dialog.'
      }}
    </p>
    <div class="export-preview" tabindex="0" :aria-label="zh ? '导出预览' : 'Export preview'">
      <div ref="sheet" class="export-sheet">
        <header class="export-doc-head">
          <div>
            <h2>{{ title }}</h2>
            <small>{{ countLabel }} · {{ dateLabel }}</small>
          </div>
          <span class="export-mark">温故 · WENGU</span>
        </header>
        <article v-for="(note, index) in notes" :key="note.id" class="export-item">
          <div class="export-item-head">
            <span class="export-index">{{ index + 1 }}</span>
            <strong>{{ subjectName(note.subject) }}</strong>
            <span v-if="note.knowledgePoints.length" class="export-tag">{{
              note.knowledgePoints.join(' · ')
            }}</span>
            <span v-if="note.errorType && note.errorType !== '待确认'" class="export-tag">{{
              causeName(note.errorType)
            }}</span>
          </div>
          <Content class="export-question" :value="note.questionText" />
          <img
            v-if="showImage && note.originalImageUrl"
            class="export-image"
            :src="note.originalImageUrl"
            :alt="zh ? '第 ' + (index + 1) + ' 题原图' : 'Image for question ' + (index + 1)"
            loading="eager"
          />
          <section v-if="showAnswer && hasCorrection(note)" class="export-block">
            <h3>{{ zh ? '订正内容' : 'Correction' }}</h3>
            <div v-if="note.wrongAnswerText?.trim()" class="export-field">
              <h4>{{ zh ? '我的答案' : 'My answer' }}</h4>
              <Content :value="note.wrongAnswerText" />
            </div>
            <div v-if="note.answerText?.trim()" class="export-field">
              <h4>{{ zh ? '正确答案' : 'Correct answer' }}</h4>
              <Content :value="note.answerText" />
            </div>
            <div v-if="note.mistakeAnalysis?.trim()" class="export-field">
              <h4>{{ zh ? '错因分析' : 'Mistake analysis' }}</h4>
              <Content :value="note.mistakeAnalysis" />
            </div>
            <div v-if="note.userNotes?.trim()" class="export-field">
              <h4>{{ zh ? '学习笔记' : 'Notes' }}</h4>
              <Content :value="note.userNotes" />
            </div>
          </section>
          <section v-if="showAnalysis && note.analysis?.trim()" class="export-block">
            <h3>{{ zh ? '解析' : 'Analysis' }}</h3>
            <SolutionSteps :value="note.analysis" />
          </section>
        </article>
      </div>
    </div>
    <template #foot>
      <button class="secondary" type="button" :disabled="printing" @click="close">
        {{ zh ? '取消' : 'Cancel' }}
      </button>
      <button class="primary" type="button" :disabled="printing" @click="exportPdf">
        <Printer />{{ printing ? (zh ? '正在准备…' : 'Preparing…') : zh ? '打印 / 保存为 PDF' : 'Print / Save as PDF' }}
      </button>
    </template>
  </Modal>
</template>
