<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { relatedLinks } from '../lib/advisorSources'
import type { Answer } from '../api/advisor'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ reply: Pick<Answer, 'answer' | 'sources'> }>()
const sources = computed(() => relatedLinks(props.reply))
const emit = defineEmits<{ navigate: [] }>()

function revealLinks(event: Event) {
  const details = event.currentTarget as HTMLDetailsElement
  // The latest reply can sit flush against the composer when the list opens.
  if (details.open) details.querySelector('a')?.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <nav v-if="sources.length" aria-label="Supporting records">
    <details v-if="sources.length > 1" @toggle="revealLinks">
      <summary>Related links <AppIcon name="arrow" /></summary>
      <RouterLink v-for="source in sources" :key="source.path" :to="source.path" @click="emit('navigate')">
        {{ source.label }}
      </RouterLink>
    </details>
    <RouterLink v-else-if="sources[0]" :to="sources[0].path" @click="emit('navigate')">
      {{ sources[0].label }}
    </RouterLink>
  </nav>
</template>

<style scoped>
nav { margin: 4px 0 -6px; font-size: 13px; white-space: normal; color: var(--rose-dark) }
summary, a { display: flex; align-items: center; min-height: 34px; padding: 5px 0; color: inherit }
summary { gap: 4px; font: inherit; list-style: none }
summary::-webkit-details-marker { display: none }
summary svg { width: 14px; height: 14px; transform: rotate(90deg) }
details[open] svg { transform: rotate(-90deg) }
details a:first-of-type { scroll-margin-block: 44px }
a { text-decoration: underline; text-underline-offset: 3px }
</style>
