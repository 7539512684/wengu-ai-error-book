<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight, CircleCheck } from 'lucide-vue-next';
import { t, lang, subjectName, causeName } from '../state';
import { causes, type Stats } from '../model';
import TutorAvatar from './TutorAvatar.vue';
import StartReview from './StartReview.vue';
const props = defineProps<{ data: Stats; from: string; to: string }>();
const copy = computed(() => t.value.practice);
const focus = computed(() => props.data.focus);
const pending = computed(() => props.data.total - props.data.mastered);
const filters = computed(() => {
  const f = focus.value;
  const range: Record<string, string> = { from: props.from, to: props.to, status: 'review' };
  if (f?.key && f.value) range[f.key] = f.value;
  return range;
});
const advice = computed(() => {
  const f = focus.value;
  if (!pending.value) return copy.value.allDone;
  if (!f?.key || !f.value || !f.count) return copy.value.revisit;
  const zh = lang.value === 'zh';
  const label = f.key === 'cause' ? causeName(f.value) : f.key === 'subject' ? subjectName(f.value) : f.value;
  const tip =
    f.key === 'cause'
      ? copy.value.suggestions[causes.indexOf(f.value as (typeof causes)[number])]
      : copy.value.template;
  const focusText =
    f.key === 'cause' ? '道错在' + label : f.key === 'tag' ? '道涉及「' + label + '」' : '道是' + label + '题';
  const intro = zh
    ? '本期收录 ' +
      props.data.total +
      ' 道错题，还有 ' +
      pending.value +
      ' 道待复习，其中 ' +
      f.count +
      ' ' +
      focusText +
      '。'
    : f.count + ' ' + label + ' ' + (f.count === 1 ? 'question needs' : 'questions need') + ' review. ';
  const limit = props.data.roundLimit || 10;
  const cap =
    f.count <= limit ? '' : zh ? '本轮先练 ' + limit + ' 道。' : ' This round covers ' + limit + ' questions.';
  return intro + (tip || copy.value.template) + cap;
});
</script>
<template>
  <section class="review-advice wide">
    <TutorAvatar />
    <div class="advice-copy">
      <h2 class="row">{{ copy.suggestion }} <CircleCheck v-if="!pending" /></h2>
      <p>{{ advice }}</p>
    </div>
    <div class="advice-actions" v-if="pending">
      <StartReview class="primary" :filters="filters" />
      <RouterLink class="link" :to="{ name: 'book', query: filters }">{{ copy.view }}<ChevronRight /></RouterLink>
    </div>
  </section>
</template>
