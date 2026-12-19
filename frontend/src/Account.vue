<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Mail, LockKeyhole, Eye, EyeOff, UserRound, LoaderCircle } from 'lucide-vue-next';
import { api, t, user, notify, failure } from './state';
import type { Student } from './model';
import LoginArtwork from './components/LoginArtwork.vue';
import brandLogo from './assets/wengu/logo.webp';
import schoolLogo from './assets/wengu/sdnu-logo.png';

const route = useRoute(),
  router = useRouter();
const mode = route.name as 'login' | 'register' | 'recover' | 'reset';
const login = mode === 'login',
  reg = mode === 'register',
  reset = mode === 'reset',
  recover = mode === 'recover';
const title = computed(() =>
  login ? t.value.welcome : reg ? t.value.register : reset ? t.value.setpw : t.value.recover,
);
const subtitle = computed(() =>
  login
    ? t.value.loginSubtitle
    : recover
      ? t.value.recoverHint
      : reg
        ? t.value.signupHint
        : t.value.resetHint,
);
const submitLabel = computed(() =>
  login ? t.value.signin : reg ? t.value.signup : recover ? t.value.sendmail : t.value.setpw,
);
const email = ref(localStorage.getItem('wengu-email') || ''),
  remember = ref(!!email.value);
const name = ref(''),
  password = ref(''),
  again = ref(''),
  visible = ref(false),
  busy = ref(false),
  error = ref(''),
  caps = ref(false);
type FieldKey = 'name' | 'email' | 'password' | 'again';
const fieldErrors = reactive<Record<FieldKey, string>>({ name: '', email: '', password: '', again: '' });
const token = String(route.query.token || '');
if (reset) history.replaceState(history.state, '', location.pathname + '#/reset');
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function capsCheck(e: KeyboardEvent) {
  caps.value = e.getModifierState?.('CapsLock') ?? false;
}
function clearField(field: FieldKey) {
  fieldErrors[field] = '';
  if (error.value) error.value = '';
}
function clearPassword() {
  clearField('password');
  fieldErrors.again = '';
}
function validate() {
  const next: Record<FieldKey, string> = { name: '', email: '', password: '', again: '' };
  if (reg && !name.value.trim()) next.name = t.value.nameRequired;
  if (!reset) {
    const account = email.value.trim();
    if (!account) next.email = t.value.fieldRequired;
    else if (!emailPattern.test(account)) next.email = t.value.emailInvalid;
  }
  if (!recover) {
    if (!password.value) next.password = t.value.fieldRequired;
    else if ((reg || reset) && password.value.length < 8) next.password = t.value.passwordShort;
  }
  if (reg || reset) {
    if (!again.value) next.again = t.value.fieldRequired;
    else if (again.value !== password.value) next.again = t.value.passwordMismatch;
  }
  let valid = true;
  for (const key of Object.keys(next) as FieldKey[]) {
    fieldErrors[key] = next[key];
    if (next[key]) valid = false;
  }
  return valid;
}
async function submit() {
  if (busy.value) return;
  error.value = '';
  if (!validate()) return;
  busy.value = true;
  try {
    const account = email.value.trim().toLowerCase();
    if (login) {
      user.value = await api<Student>('/auth/login', 'POST', { email: account, password: password.value });
      if (remember.value) localStorage.setItem('wengu-email', account);
      else localStorage.removeItem('wengu-email');
      const next = String(route.query.next || '/');
      await router.replace(next.startsWith('/') && !next.startsWith('//') ? next : '/');
    } else {
      if (reg) await api('/auth/register', 'POST', { email: account, name: name.value, password: password.value });
      if (recover) await api('/auth/recovery', 'POST', { email: account });
      if (reset) {
        await api('/auth/reset', 'POST', { token, password: password.value });
        user.value = null;
      }
      await router.replace('/login');
      notify(reg ? t.value.registerOk : recover ? t.value.mailSent : t.value.pwChanged);
    }
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="login auth-page">
    <div class="auth-main">
      <div class="auth-form-area">
        <div class="auth-panel">
          <div class="auth-brand">
            <img
              class="auth-logo"
              :src="brandLogo"
              width="1087"
              height="787"
              alt=""
              aria-hidden="true"
              draggable="false"
            />
            <span class="auth-wordmark">{{ t.shell.wordmark }}</span>
          </div>
          <form class="auth-form" :aria-busy="busy" novalidate @submit.prevent="submit">
            <header class="account-heading">
              <h1>{{ title }}</h1>
              <p>{{ subtitle }}</p>
            </header>
            <div class="auth-fields">
              <div v-if="reg" class="auth-field">
                <label class="auth-label" for="auth-name">{{ t.nickname }}</label>
                <div class="auth-control" :class="{ 'is-invalid': !!fieldErrors.name }">
                  <UserRound aria-hidden="true" />
                  <input
                    id="auth-name"
                    v-model.trim="name"
                    name="name"
                    type="text"
                    autocomplete="nickname"
                    maxlength="40"
                    required
                    :aria-invalid="!!fieldErrors.name"
                    :aria-describedby="fieldErrors.name ? 'auth-name-error' : undefined"
                    @input="clearField('name')"
                  />
                </div>
                <p v-if="fieldErrors.name" id="auth-name-error" class="auth-field-error" role="alert">
                  {{ fieldErrors.name }}
                </p>
              </div>
              <div v-if="!reset" class="auth-field">
                <label class="auth-label" for="auth-email">{{ t.loginEmailLabel }}</label>
                <div class="auth-control" :class="{ 'is-invalid': !!fieldErrors.email }">
                  <Mail aria-hidden="true" />
                  <input
                    id="auth-email"
                    v-model="email"
                    name="email"
                    type="email"
                    inputmode="email"
                    autocomplete="email"
                    maxlength="254"
                    required
                    :placeholder="t.loginEmailHint"
                    :aria-invalid="!!fieldErrors.email"
                    :aria-describedby="fieldErrors.email ? 'auth-email-error' : undefined"
                    @input="clearField('email')"
                  />
                </div>
                <p v-if="fieldErrors.email" id="auth-email-error" class="auth-field-error" role="alert">
                  {{ fieldErrors.email }}
                </p>
              </div>
              <div v-if="!recover" class="auth-field">
                <label class="auth-label" for="auth-password">{{ reset ? t.newpw : t.password }}</label>
                <div class="auth-control" :class="{ 'is-invalid': !!fieldErrors.password }">
                  <LockKeyhole aria-hidden="true" />
                  <input
                    id="auth-password"
                    v-model="password"
                    name="password"
                    required
                    :placeholder="login ? t.passwordHint : t.pwHint"
                    :type="visible ? 'text' : 'password'"
                    :autocomplete="login ? 'current-password' : 'new-password'"
                    :minlength="login ? 1 : 8"
                    maxlength="128"
                    :aria-invalid="!!fieldErrors.password"
                    :aria-describedby="fieldErrors.password ? 'auth-password-error' : undefined"
                    @input="clearPassword"
                    @keydown="capsCheck"
                    @keyup="capsCheck"
                    @blur="caps = false"
                  />
                  <button
                    type="button"
                    class="auth-eye"
                    :aria-label="t.showPw"
                    :aria-pressed="visible"
                    :title="t.showPw"
                    @click="visible = !visible"
                  >
                    <Eye v-if="visible" aria-hidden="true" />
                    <EyeOff v-else aria-hidden="true" />
                  </button>
                </div>
                <p v-if="caps" class="auth-caps" role="status">{{ t.capsLock }}</p>
                <p v-if="fieldErrors.password" id="auth-password-error" class="auth-field-error" role="alert">
                  {{ fieldErrors.password }}
                </p>
              </div>
              <div v-if="reg || reset" class="auth-field">
                <label class="auth-label" for="auth-confirm">{{ t.checkPw }}</label>
                <div class="auth-control" :class="{ 'is-invalid': !!fieldErrors.again }">
                  <LockKeyhole aria-hidden="true" />
                  <input
                    id="auth-confirm"
                    v-model="again"
                    name="confirm"
                    type="password"
                    autocomplete="new-password"
                    maxlength="128"
                    required
                    :aria-invalid="!!fieldErrors.again"
                    :aria-describedby="fieldErrors.again ? 'auth-confirm-error' : undefined"
                    @input="clearField('again')"
                  />
                </div>
                <p v-if="fieldErrors.again" id="auth-confirm-error" class="auth-field-error" role="alert">
                  {{ fieldErrors.again }}
                </p>
              </div>
            </div>
            <div v-if="login" class="auth-meta">
              <label class="auth-remember" for="auth-remember">
                <input id="auth-remember" v-model="remember" type="checkbox" name="remember" />
                <span>{{ t.remember }}</span>
              </label>
              <RouterLink class="auth-quiet-link" to="/recover">{{ t.forgot }}</RouterLink>
            </div>
            <p v-if="error" class="auth-error" role="alert" aria-live="polite">{{ error }}</p>
            <button class="auth-submit" type="submit" :disabled="busy" :aria-busy="busy">
              <LoaderCircle v-if="busy" class="auth-spin" aria-hidden="true" />
              <span>{{ busy ? t.loading : submitLabel }}</span>
            </button>
            <div class="auth-switch">
              <template v-if="login">
                <span>{{ t.noAccount }}</span>
                <RouterLink class="auth-inline-link" to="/register">{{ t.signup }}</RouterLink>
              </template>
              <RouterLink v-else class="auth-inline-link" to="/login">{{ t.backLogin }}</RouterLink>
            </div>
            <p v-if="login" class="auth-legal">
              {{ t.agreeLead }}
              <RouterLink class="auth-legal-link" to="/terms">{{ t.terms }}</RouterLink>
              {{ t.agreeAnd }}
              <RouterLink class="auth-legal-link" to="/privacy">{{ t.privacy }}</RouterLink>
            </p>
          </form>
        </div>
      </div>
      <footer class="auth-foot">
        <img :src="schoolLogo" width="18" height="18" alt="" aria-hidden="true" draggable="false" />
        <span>{{ t.schoolName }}</span>
      </footer>
    </div>
    <aside class="auth-showcase">
      <LoginArtwork />
    </aside>
  </div>
</template>
