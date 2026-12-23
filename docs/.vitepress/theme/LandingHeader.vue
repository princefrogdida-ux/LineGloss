<script setup lang="ts">
import { withBase } from 'vitepress'
defineProps<{ en?: boolean; languageLink: string }>()
</script>
<template>
  <a class="bv-home-skip" href="#VPContent">{{ en ? 'Skip to content' : '跳到正文' }}</a>
  <header class="bv-home-header">
    <nav :aria-label="en ? 'Main navigation' : '主导航'">
      <a
        class="bv-home-brand"
        :href="withBase(en ? '/en/' : '/')"
        :aria-label="en ? 'LineGloss' : '行间译'"
        ><img :src="withBase('/brand-icon.webp')" width="38" height="38" alt="" />
        <span class="bv-home-brand-text"
          ><strong :lang="en ? 'en' : 'zh-CN'">{{ en ? 'LineGloss' : '行间译' }}</strong></span
        ></a
      >
      <div class="bv-home-links">
        <a class="bv-home-features" :href="withBase((en ? '/en/' : '/') + '#features')">{{
          en ? 'Features' : '功能'
        }}</a>
        <a :href="withBase((en ? '/en' : '') + '/docs/')">{{ en ? 'Docs' : '使用文档' }}</a>
        <a :href="withBase((en ? '/en' : '') + '/guide/support')">{{ en ? 'Reading guide' : '阅读指南' }}</a>
        <a
          class="bv-home-language bv-language"
          :href="languageLink"
          :hreflang="en ? 'zh-CN' : 'en'"
          :aria-label="en ? '切换到简体中文' : 'Switch to English'"
          >{{ en ? '中文' : 'EN' }}</a
        >
      </div>
    </nav>
  </header>
</template>
