<script setup lang="ts">
import { computed } from 'vue';
import { ArrowLeft, ArrowRight } from 'lucide-vue-next';
import { t, user } from '../state';
import XiaowenImage from './XiaowenImage.vue';
import brandLogo from '../assets/wengu/logo.webp';
import schoolLogo from '../assets/wengu/sdnu-logo.png';

const props = defineProps<{
  /** 文档主标题，例如「用户协议」「隐私政策」 */
  title: string;
  /** 最近更新时间文案，直接使用现有真实文案，不在此处生成日期 */
  updated: string;
  /** 标题右侧的小温插画：协议用 reading，隐私用 holdingBook */
  mascot: 'reading' | 'holdingBook';
  /** 标题中需要浅青色荧光笔划线的文字片段，缺省时不划线 */
  mark?: string;
  /** 返回登录文案 */
  backLabel: string;
  /** 相关协议路由与名称 */
  relatedTo: string;
  relatedLabel: string;
}>();

// 登录用户直接打开协议页时不再提示“返回登录”（/login 会把已登录用户送回首页），
// 统一回到应用首页；访客则回到登录页。
const backTo = computed(() => (user.value ? '/' : '/login'));
const backText = computed(() => (user.value ? t.value.backHome : props.backLabel));

// 将标题拆成「前 / 高亮 / 后」三段，用与登录页一致的手绘划线标记高亮片段。
const titleParts = computed(() => {
  const title = props.title;
  const mark = props.mark ?? '';
  const at = mark ? title.indexOf(mark) : -1;
  if (!mark || at < 0) return { before: title, mark: '', after: '' };
  return { before: title.slice(0, at), mark, after: title.slice(at + mark.length) };
});
</script>

<template>
  <div class="login legal-page">
    <header class="legal-top">
      <div class="legal-top-inner">
        <RouterLink class="legal-brand" :to="backTo">
          <img
            class="legal-logo"
            :src="brandLogo"
            width="1087"
            height="787"
            alt=""
            aria-hidden="true"
            draggable="false"
          />
          <span class="legal-wordmark">{{ t.shell.wordmark }}</span>
        </RouterLink>
        <nav class="legal-top-nav">
          <RouterLink class="legal-nav-link" :to="backTo">
            <ArrowLeft aria-hidden="true" />{{ backText }}
          </RouterLink>
        </nav>
      </div>
    </header>

    <main class="legal-main">
      <article class="legal-article">
        <header class="legal-head">
          <div class="legal-head-text">
            <h1 class="legal-title">
              {{ titleParts.before
              }}<span v-if="titleParts.mark" class="legal-mark"
                ><svg
                  class="legal-marker"
                  viewBox="0 0 200 24"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  focusable="false"
                  ><path
                    d="M5 16C31 10 56 12 83 8c29-4 60 1 87-3 11-1 20 1 26-1l-2 9c-20 3-42 1-66 5-29 4-56 1-82 4-16 2-31-1-43 0Z"
                    fill="#BCE6E1"
                /></svg
                ><span class="legal-mark-text">{{ titleParts.mark }}</span></span
              >{{ titleParts.after }}
            </h1>
            <p class="legal-updated">{{ updated }}</p>
          </div>
          <XiaowenImage
            class="legal-mascot"
            :name="mascot"
            width="var(--legal-mascot-size)"
            alt=""
            decorative
          />
        </header>

        <div class="legal-body">
          <slot />
        </div>

        <nav class="legal-foot-nav">
          <RouterLink class="legal-nav-link legal-next" :to="relatedTo">
            {{ relatedLabel }}<ArrowRight aria-hidden="true" />
          </RouterLink>
        </nav>
      </article>

      <footer class="legal-school">
        <img :src="schoolLogo" width="18" height="18" alt="" aria-hidden="true" draggable="false" />
        <span>{{ t.schoolName }}</span>
      </footer>
    </main>
  </div>
</template>
