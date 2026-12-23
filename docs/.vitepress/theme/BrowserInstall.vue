<script setup lang="ts">
import { withBase } from 'vitepress'
defineProps<{ en?: boolean; showDocs?: boolean }>()
</script>
<template>
  <div class="bv-install">
    <div class="bv-install-actions">
      <a class="bv-button bv-primary" :href="withBase((en ? '/en' : '') + '/guide/offline-install')">{{ en ? 'Build and install' : '构建与安装' }}</a>
      <a
        v-if="showDocs"
        class="bv-button bv-secondary bv-docs-link"
        :href="withBase((en ? '/en' : '') + '/docs/')"
        >{{ en ? 'Documentation' : '使用文档' }}</a
      >
    </div>
  </div>
</template>
