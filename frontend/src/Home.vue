<script setup lang="ts">
import { ref, watch } from 'vue';
import { useLayoutStore } from './stores/layout';
import { ask } from './confirm';
import { ChevronRight, Trash2 } from 'lucide-vue-next';
import { Tag as TTag } from 'tdesign-vue-next/es/tag';
import { api, failure, notify, t } from './state';
import { useNotes, useSmallScreen } from './useNotes';
import WelcomeBanner from './components/WelcomeBanner.vue';
import StudyOverview from './components/StudyOverview.vue';
import EntryActions from './components/EntryActions.vue';
import NoteItems from './components/NoteItems.vue';

const small = useSmallScreen();
const displayId = ref('');
const { data, error, load } = useNotes(() => new URLSearchParams({ limit: '5', preview: 'review' }));
const layout = useLayoutStore();
watch([() => layout.today, () => layout.revision], load);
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
  <div v-if="error" class="panel padded stack">
    <p role="alert">{{ error }}</p>
    <button class="link" @click="load">{{ t.retry }}</button>
  </div>
  <div v-else-if="!data" class="page-skeleton" role="status" :aria-label="t.loading">
    <i v-for="n in 5" :key="n"></i>
  </div>
  <div v-else class="home-content">
    <WelcomeBanner
      :info="data.overview"
      :preview="data.reviewPreview"
      @focus-note="displayId = $event"
      @refresh="load"
    />
    <EntryActions v-if="small" />
    <StudyOverview :info="data.overview" :today="data.today" />
    <section v-if="data.drafts.length" class="panel home-panel drafts-panel">
      <h2>{{ t.drafts }}</h2>
      <div v-for="d in data.drafts" :key="d.id" class="line draft">
        <RouterLink class="row" :to="'/notes/' + d.id"
          ><t-tag class="tag" :title="false">{{ t.pending }}</t-tag
          >{{ d.questionText }}</RouterLink
        >
        <button class="iconbtn danger" :aria-label="t.discard" @click="discard(d.id, d.version)">
          <Trash2 />
        </button>
      </div>
    </section>

    <section id="recent" v-section class="panel home-panel recent-panel">
      <div class="line home-heading">
        <h2>{{ t.recent }}</h2>
        <RouterLink class="more" to="/notebooks">{{ t.all }}<ChevronRight /></RouterLink>
      </div>
      <NoteItems
        v-if="data.items.length"
        :preview-id="displayId"
        :items="data.items"
        :today="data.today"
        recent
      />
      <div v-else class="empty">{{ t.emptyHome }}</div>
    </section>
  </div>
</template>
