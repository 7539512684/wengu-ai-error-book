<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Mail, LockKeyhole, Eye, EyeOff, ArrowRight, UserRound } from 'lucide-vue-next';
import { Button as TButton } from 'tdesign-vue-next/es/button';
import { Checkbox as TCheckbox } from 'tdesign-vue-next/es/checkbox';
import { api, t, user, notify, failure } from './state';
import type { Student } from './model';
import LoginArtwork from './components/LoginArtwork.vue';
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
const email = ref(localStorage.getItem('wengu-email') || ''),
  remember = ref(!!email.value);
const name = ref(''),
  password = ref(''),
  again = ref(''),
  visible = ref(false),
  busy = ref(false),
  error = ref('');
const token = String(route.query.token || '');
if (reset) history.replaceState(history.state, '', location.pathname + '#/reset');
let lit: HTMLElement | null = null;
function glint(event: PointerEvent) {
  const target =
    (event.target as HTMLElement | null)?.closest<HTMLElement>(
      '.input-wrap, .account-form .primary',
    ) ?? null;
  if (lit && lit !== target) {
    lit.style.removeProperty('--lx');
    lit.style.removeProperty('--ly');
  }
  lit = target;
  if (!target) return;
  const rect = target.getBoundingClientRect();
  target.style.setProperty('--lx', (((event.clientX - rect.left) / rect.width) * 100).toFixed(1) + '%');
  target.style.setProperty('--ly', (((event.clientY - rect.top) / rect.height) * 100).toFixed(1) + '%');
}
function unglint() {
  lit?.style.removeProperty('--lx');
  lit?.style.removeProperty('--ly');
  lit = null;
}
async function submit() {
  if (busy.value) return;
  if ((reg || reset) && password.value !== again.value) {
    error.value = t.value.invalid;
    return;
  }
  busy.value = true;
  error.value = '';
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
  <div class="login">
    <svg class="lens-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <filter id="lens-field" x="-6%" y="-8%" width="112%" height="116%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.011 0.016" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="18" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="lens-action" x="-6%" y="-10%" width="112%" height="120%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.014 0.022" numOctaves="2" seed="3" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="24" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
    <div class="login-panel">
      <LoginArtwork />
      <div class="login-page">
        <form
          class="account-form stack"
          @submit.prevent="submit"
          @pointermove="glint"
          @pointerleave="unglint"
        >
        <div class="account-heading">
          <h1>{{ title }}</h1>
          <p class="muted">
            {{ recover ? t.recoverHint : reg ? t.signupHint : reset ? t.resetHint : t.loginHint }}
          </p>
        </div>
        <label v-if="reg" class="field"
          >{{ t.nickname
          }}<span class="input-wrap"
            ><UserRound /><input v-model.trim="name" required maxlength="40" autocomplete="nickname" /></span
        ></label>
        <label v-if="!reset" class="field"
          >{{ t.email
          }}<span class="input-wrap"
            ><Mail /><input
              name="email"
              v-model="email"
              type="email"
              autocomplete="email"
              maxlength="254"
              required
              :placeholder="t.emailHint" /></span
        ></label>
        <label v-if="!recover" class="field"
          >{{ reset ? t.newpw : t.password
          }}<span class="input-wrap"
            ><LockKeyhole /><input
              name="password"
              v-model="password"
              required
              :placeholder="login ? t.passwordHint : t.pwHint"
              :type="visible ? 'text' : 'password'"
              :autocomplete="login ? 'current-password' : 'new-password'"
              :minlength="login ? 1 : 8"
              maxlength="128" /><button
              type="button"
              class="iconbtn"
              :aria-label="t.showPw"
              :aria-pressed="visible"
              @click="visible = !visible"
            >
              <Eye v-if="visible" /><EyeOff v-else /></button></span
        ></label>
        <label v-if="reset || reg" class="field"
          >{{ t.checkPw
          }}<span class="input-wrap"
            ><LockKeyhole /><input
              type="password"
              name="confirm"
              v-model="again"
              autocomplete="new-password"
              maxlength="128"
              required /></span
        ></label>
        <div v-if="login" class="line">
          <t-checkbox v-model="remember" class="row small remember-email">{{ t.remember }}</t-checkbox
          ><RouterLink class="link" to="/recover">{{ t.forgot }}</RouterLink>
        </div>
        <div v-if="error" role="alert" class="mini-hint danger">{{ error }}</div>
        <t-button class="primary full" type="submit" variant="text" theme="default" :disabled="busy">
          {{ busy ? t.loading : login ? t.signin : reg ? t.signup : recover ? t.sendmail : t.setpw }}<ArrowRight />
        </t-button>
        <div class="center small muted">
          <template v-if="login"
            >{{ t.noAccount }} <RouterLink class="link" to="/register">{{ t.signup }}</RouterLink></template
          ><RouterLink v-else class="link" to="/login">{{ t.backLogin }}</RouterLink>
        </div>
        </form>
      </div>
    </div>
  </div>
</template>
