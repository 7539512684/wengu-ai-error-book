<script setup lang="ts">
import { LogOut } from 'lucide-vue-next';
import { t } from '../state';
import { useLayoutStore } from '../stores/layout';

const layout = useLayoutStore();
</script>

<template>
  <button
    type="button"
    :disabled="layout.signingOut || layout.savingTheme"
    :aria-label="t.signout"
    :title="t.signout"
    @click="layout.signOut"
  >
    <LogOut aria-hidden="true" /><span>{{ t.signout }}</span>
  </button>
</template>
