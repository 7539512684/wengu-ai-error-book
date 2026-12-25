<script setup lang="ts">
import { ask } from './confirm';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Github,
  Info,
  Languages,
  LockKeyhole,
  Palette,
  Pencil,
  ShieldCheck,
} from 'lucide-vue-next';
import SignOutButton from './components/SignOutButton.vue';
import { user, api, t, profile, notify, failure } from './state';
import type { Student } from './model';
import Modal from './Modal.vue';
const repo = 'https://github.com/7539512684/wengu-ai-error-book';
const router = useRouter(),
  panel = ref(''),
  busy = ref(false),
  avatarBusy = ref(false),
  error = ref('');
const avatarInput = ref<HTMLInputElement>();
const form = ref({
  name: '',
  email: '',
  stage: '',
  enrollment: '',
  currentPassword: '',
  password: '',
  again: '',
});
function init(view: string) {
  if (!user.value) return;
  const { name, email, stage, enrollment } = user.value;
  form.value = {
    name,
    email,
    stage,
    enrollment: enrollment || '',
    currentPassword: '',
    password: '',
    again: '',
  };
  panel.value = view;
  error.value = '';
}
async function save() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  const { name, email, stage, enrollment, currentPassword, password, again } = form.value;
  try {
    if (panel.value === 'edit') {
      await profile({ name, email, stage, enrollment });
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
async function pickAvatar(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 12_000_000
  ) {
    notify(t.value.avatarInvalid);
    return;
  }
  const url = URL.createObjectURL(file);
  avatarBusy.value = true;
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    await profile({ avatar: canvas.toDataURL('image/jpeg', 0.9) });
    notify(t.value.changed);
  } catch (e) {
    notify(failure(e));
  } finally {
    avatarBusy.value = false;
    URL.revokeObjectURL(url);
  }
}
</script>
<template>
  <div v-if="user" class="settings stack">
    <section class="panel padded line wrap">
      <div class="row">
        <div class="avatar-field">
          <span class="avatar big">
            <img v-if="user.avatar" :src="user.avatar" alt="" />
            <template v-else>{{ Array.from(user.name || user.email)[0]?.toUpperCase() }}</template>
          </span>
          <button
            type="button"
            class="avatar-edit"
            :disabled="avatarBusy"
            :aria-label="t.changeAvatar"
            :title="t.changeAvatar"
            @click="avatarInput?.click()"
          >
            <Camera aria-hidden="true" />
          </button>
          <input
            ref="avatarInput"
            class="avatar-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            @change="pickAvatar"
          />
        </div>
        <div>
          <h2>{{ user.name }}</h2>
          <small>{{ user.email }}</small>
        </div>
      </div>
      <button class="secondary" @click="init('edit')"><Pencil />{{ t.profile }}</button>
    </section>
    <section class="panel padded">
      <h2>{{ t.settings }}</h2>
      <div class="line setting">
        <span class="row"><LockKeyhole />{{ t.password }}</span
        ><button class="link" @click="init('pw')">{{ t.editpw }}<ChevronRight /></button>
      </div>
      <label class="line setting"
        ><span class="row"><Palette />{{ t.theme }}</span
        ><span class="setting-select"
          ><select
            :disabled="busy"
            :value="user.theme"
            @change="update({ theme: ($event.target as HTMLSelectElement).value as Student['theme'] })"
          >
            <option value="light">{{ t.light }}</option>
            <option value="dark">{{ t.dark }}</option>
            <option value="system">{{ t.system }}</option>
          </select>
          <ChevronDown aria-hidden="true" /></span
      ></label>
      <label class="line setting"
        ><span class="row"><Languages />{{ t.language }}</span
        ><span class="setting-select"
          ><select
            :disabled="busy"
            :value="user.lang"
            @change="update({ lang: ($event.target as HTMLSelectElement).value as Student['lang'] })"
          >
            <option value="zh">简体中文</option>
            <option value="en">English</option>
          </select>
          <ChevronDown aria-hidden="true" /></span
      ></label>
      <div class="line setting wrap">
        <div>
          <h3>{{ t.deepseek }}</h3>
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
      <div class="line setting">
        <span class="row"><Info />{{ t.about }}</span
        ><a
          class="secondary"
          :href="repo"
          target="_blank"
          rel="noopener noreferrer"
          ><Github />{{ t.githubRepo }}</a
        >
      </div>
    </section>
    <div class="line">
      <SignOutButton class="secondary danger profile-logout" />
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
          <label class="field"
            >{{ t.enrollment
            }}<input
              v-model.trim="form.enrollment"
              maxlength="40"
              :placeholder="t.enrollmentHint"
          /></label>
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
        ><button class="secondary" :disabled="busy" @click="panel = ''">{{ t.cancel }}</button
        ><button class="primary" form="profile" :disabled="busy">{{ t.save }}</button></template
      >
    </Modal>
  </div>
</template>
