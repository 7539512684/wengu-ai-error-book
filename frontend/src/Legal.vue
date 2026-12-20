<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { t } from './state';
import LegalDocumentLayout from './components/LegalDocumentLayout.vue';

const route = useRoute();
const terms = computed(() => route.name === 'terms');
const title = computed(() => (terms.value ? t.value.termsTitle : t.value.privacyTitle));
const mark = computed(() => (terms.value ? t.value.termsMark : t.value.privacyMark));
const sections = computed(() => (terms.value ? t.value.termsSections : t.value.privacySections));
const mascot = computed<'reading' | 'holdingBook'>(() => (terms.value ? 'reading' : 'holdingBook'));
const relatedTo = computed(() => (terms.value ? '/privacy' : '/terms'));
const relatedLabel = computed(() => (terms.value ? t.value.viewPrivacy : t.value.viewTerms));
</script>
<template>
  <LegalDocumentLayout
    :title="title"
    :updated="t.legalUpdated"
    :mascot="mascot"
    :mark="mark"
    :back-label="t.backLogin"
    :related-to="relatedTo"
    :related-label="relatedLabel"
  >
    <section v-for="(s, i) in sections" :key="i">
      <h2>{{ s.h }}</h2>
      <p>{{ s.p }}</p>
    </section>
  </LegalDocumentLayout>
</template>
