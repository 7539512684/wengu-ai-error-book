<script setup lang="ts">
import { watch } from 'vue';
import { useLayoutStore } from './stores/layout';
import { ask } from './confirm';
import { ChevronRight, Plus, Trash2 } from 'lucide-vue-next';
import { api, failure, lang, localDate, notify, open, subjectName, t } from './state';
import { useNotes } from './useNotes';
import TodayReview from './components/TodayReview.vue';
import HomeEntries from './components/HomeEntries.vue';
import RecentNotes from './components/RecentNotes.vue';
import XiaowenImage from './components/XiaowenImage.vue';

const { data, error, load } = useNotes(() => new URLSearchParams({ limit: '8', preview: 'review' }));
const layout = useLayoutStore();
watch([() => layout.today, () => layout.revision], load);
function draftTime(ts?: number) {
  if (!ts) return '';
  const day = localDate(ts);
  const options: Intl.DateTimeFormatOptions = { timeZone: 'Asia/Shanghai' };
  if (day === layout.today)
    return new Intl.DateTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en-US', {
      ...options,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(ts);
  return new Intl.DateTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en-US', {
    ...options,
    month: 'short',
    day: 'numeric',
  }).format(ts);
}
async function discard(id: string, version: number) {
  if (!(await ask(t.value.discardConfirm, t.value.shell.delete, true))) return;
  try {
    await api('/notes/' + id + '?version=' + version, 'DELETE');
    await load();
  } catch (e) {
    notify(failure(e));
  }
}
</script>
<template>
  <div v-if="error" class="panel padded stack home-error">
    <p role="alert">{{ error }}</p>
    <button class="link" @click="load">{{ t.retry }}</button>
  </div>
  <div v-else-if="!data" class="page-skeleton home-skeleton" role="status" :aria-label="t.loading">
    <i></i><i></i><i></i>
  </div>
  <div v-else class="home-content">
    <TodayReview
      :info="data.overview"
      :preview="data.reviewPreview"
      @refresh="load"
    />
    <HomeEntries />

    <section v-if="data.drafts.length" id="drafts" class="home-drafts" aria-labelledby="drafts-title">
      <h2 id="drafts-title" class="section-title">{{ t.continueDrafts }}</h2>
      <div class="draft-list">
        <div v-for="d in data.drafts" :key="d.id" class="draft-row">
          <span class="draft-tag">{{ t.draftBadge }}</span>
          <RouterLink class="draft-copy" :to="'/notes/' + d.id">
            <span class="draft-excerpt">{{ d.questionText || t.untitledDraft }}</span>
            <small v-if="d.subject || d.updatedAt" class="draft-meta">
              <template v-if="d.subject">{{ subjectName(d.subject) }} · </template>{{ draftTime(d.updatedAt) }}
            </small>
          </RouterLink>
          <RouterLink class="draft-edit" :to="'/notes/' + d.id"
            >{{ t.draftEdit }}<ChevronRight aria-hidden="true"
          /></RouterLink>
          <button
            type="button"
            class="iconbtn draft-del danger"
            :aria-label="t.discard"
            :title="t.discard"
            @click="discard(d.id, d.version)"
          >
            <Trash2 aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>

    <section id="recent" v-section class="home-recent" aria-labelledby="recent-title">
      <div class="line home-heading">
        <h2 id="recent-title" class="section-title">{{ t.recent }}</h2>
        <RouterLink class="more" to="/notebooks">{{ t.all }}<ChevronRight aria-hidden="true" /></RouterLink>
      </div>
      <RecentNotes v-if="data.items.length" :items="data.items" :today="data.today" />
      <div v-else class="recent-empty">
        <template v-if="data.overview.total">
          <XiaowenImage name="holdingBook" :width="110" decorative />
          <p>{{ t.recentEmpty }}</p>
          <button type="button" class="link" @click="open('photo')">
            <Plus aria-hidden="true" />{{ t.addQuestion }}
          </button>
        </template>
        <p v-else class="recent-empty-text">{{ t.recentEmpty }}</p>
      </div>
    </section>
  </div>
</template>
