<script setup>
import { useRoute } from 'vue-router'
const route = useRoute()
import SiteNav from './components/SiteNav.vue'
import CometTrail from './components/CometTrail.vue'
</script>

<template>
  <div class="local-test-badge">LOCAL LAB · 本地实验版</div>
  <SiteNav />
  <router-view v-slot="{ Component }">
    <transition name="fade" mode="out-in">
      <component :is="Component" />
    </transition>
  </router-view>
  <CometTrail v-if="!['lab','music'].includes(route.name)" />
</template>

<style>
.local-test-badge { position: fixed; left: 12px; bottom: 12px; z-index: 90; padding: 3px 9px; border-radius: 8px; color: #d1cae0; background: #11182bcc; border: 1px solid #ffffff22; font: 10px/1.8 system-ui; pointer-events: none; }
.reader-focused .local-test-badge { display: none; }
</style>
