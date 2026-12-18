<script setup lang="ts">
import { ask } from './confirm';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { ChevronRight, Languages, LockKeyhole, Palette, Pencil, ShieldCheck } from 'lucide-vue-next';
import { Button as TButton } from 'tdesign-vue-next/es/button';
import SignOutButton from './components/SignOutButton.vue';
import { user, api, t, profile, notify, failure } from './state';
import type { Student } from './model';
import Modal from './Modal.vue';
const router = useRouter(),
  panel = ref(''),
  busy = ref(false),
  error = ref('');
const form = ref({ name: '', email: '', stage: '', currentPassword: '', password: '', again: '' });
function init(view: string) {
  if (!user.value) return;
  const { name, email, stage } = user.value;
  form.value = { name, email, stage, currentPassword: '', password: '', again: '' };
  panel.value = view;
  error.value = '';
}
async function save() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  const { name, email, stage, currentPassword, password, again } = form.value;
  try {
    if (panel.value === 'edit') {
      await profile({ name, email, stage });
      notify(t.value.changed);
    } else {
      if (password !== again) throw Error('invalid');
      await api('/me/password', 'PUT', { currentPassword, password });
      user.value = null;
      await router.replace('/login');
      notify(t.value.pwChanged);
    }
    panel.value = '';
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}
async function update(patch: Partial<Student>) {
  busy.value = true;
  try {
    await profile(patch);
  } catch (e) {
    notify(failure(e));
  } finally {
    busy.value = false;
  }
}
async function consent(e: Event) {
  const input = e.target as HTMLInputElement;
  if (input.checked && !(await ask(t.value.consentAsk, t.value.shell.allow))) {
    input.checked = false;
    return;
  }
  void update({ aiConsent: input.checked });
}
</script>
<template>
  <div v-if="user" class="settings stack">
    <section class="panel padded line wrap">
      <div class="row">
        <span class="avatar big">{{ Array.from(user.name || user.email)[0]?.toUpperCase() }}</span>
        <div>
          <h2>{{ user.name }}</h2>
          <small>{{ user.email }}</small>
        </div>
      </div>
      <t-button variant="text" theme="default" type="button" class="secondary" @click="init('edit')"
        ><Pencil />{{ t.profile }}</t-button
      >
    </section>
    <section class="panel padded">
      <h2>{{ t.settings }}</h2>
      <div class="line setting">
        <span class="row"><LockKeyhole />{{ t.password }}</span
        ><button class="link" @click="init('pw')">{{ t.editpw }}<ChevronRight /></button>
      </div>
      <label class="line setting"
        ><span class="row"><Palette />{{ t.theme }}</span
        ><select
          :disabled="busy"
          :value="user.theme"
          @change="update({ theme: ($event.target as HTMLSelectElement).value as Student['theme'] })"
        >
          <option value="light">{{ t.light }}</option>
          <option value="dark">{{ t.dark }}</option>
          <option value="system">{{ t.system }}</option>
        </select></label
      >
      <label class="line setting"
        ><span class="row"><Languages />{{ t.language }}</span
        ><select
          :disabled="busy"
          :value="user.lang"
          @change="update({ lang: ($event.target as HTMLSelectElement).value as Student['lang'] })"
        >
          <option value="zh">简体中文</option>
          <option value="en">English</option>
        </select></label
      >
      <div class="line setting wrap">
        <div>
          <h3>{{ t.doubao }}</h3>
          <small>{{ user.configured ? t.configured : t.offline }}</small>
        </div>
        <p v-if="!user.configured" class="tip">{{ t.serviceNote }}</p>
      </div>
      <label class="line setting"
        ><span class="row"><ShieldCheck />{{ t.consent }}</span
        ><input
          type="checkbox"
          class="preference-switch"
          :disabled="busy"
          :checked="user.aiConsent"
          @change="consent"
      /></label>
    </section>
    <div class="line">
      <a class="link" href="/api/backup" download="wengu-notes.json">{{ t.exportNotes }}</a><SignOutButton
        class="secondary danger profile-logout"
      />
    </div>
    <Modal
      v-if="panel"
      :title="panel === 'edit' ? t.profile : t.editpw"
      :error="error"
      :busy="busy"
      @close="panel = ''"
    >
      <form class="stack" id="profile" @submit.prevent="save">
        <template v-if="panel === 'edit'">
          <label class="field"
            >{{ t.nickname }}<input required v-model.trim="form.name" maxlength="40"
          /></label>
          <label class="field"
            >{{ t.email }}<input type="email" required v-model.trim="form.email" maxlength="254"
          /></label>
          <label class="field"
            >{{ t.stage
            }}<select v-model="form.stage">
              <option value="">{{ t.optional }}</option>
              <option
                v-for="(k, i) in ['primary', 'junior_high', 'senior_high', 'university']"
                :key="k"
                :value="k"
              >
                {{ t.stages[i] }}
              </option>
            </select></label
          >
        </template>
        <template v-else
          ><label class="field"
            >{{ t.oldpw
            }}<input required type="password" v-model="form.currentPassword" autocomplete="current-password"
          /></label>
          <label class="field"
            >{{ t.newpw
            }}<input
              required
              type="password"
              v-model="form.password"
              autocomplete="new-password"
              minlength="8"
              maxlength="128"
          /></label>
          <label class="field"
            >{{ t.confirmPw
            }}<input required type="password" v-model="form.again" autocomplete="new-password" /></label
        ></template>
      </form>
      <template #foot
        ><t-button
          variant="text"
          theme="default"
          type="button"
          class="secondary"
          :disabled="busy"
          @click="panel = ''"
          >{{ t.cancel }}</t-button
        ><t-button
          variant="text"
          theme="default"
          type="submit"
          class="primary"
          form="profile"
          :disabled="busy"
          >{{ t.save }}</t-button
        ></template
      >
    </Modal>
  </div>
</template>
