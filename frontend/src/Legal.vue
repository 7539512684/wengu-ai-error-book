<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft } from 'lucide-vue-next';
import { t } from './state';
import photo from './assets/wengu/tianyi.webp';
const route = useRoute();
const terms = route.name === 'terms';
const title = computed(() => (terms ? t.value.termsTitle : t.value.privacyTitle));
const sections = computed(() => (terms ? t.value.termsSections : t.value.privacySections));
</script>
<template>
  <div class="login legal-page">
    <div class="login-visual" aria-hidden="true">
      <img class="login-photo" :src="photo" alt="" draggable="false" />
    </div>
    <div class="legal-wrap">
      <article class="legal-card">
        <RouterLink class="legal-back" to="/login"><ArrowLeft />{{ t.backLogin }}</RouterLink>
        <h1>{{ title }}</h1>
        <p class="legal-updated">{{ t.legalUpdated }}</p>
        <section v-for="(s, i) in sections" :key="i">
          <h2>{{ s.h }}</h2>
          <p>{{ s.p }}</p>
        </section>
      </article>
    </div>
  </div>
</template>
