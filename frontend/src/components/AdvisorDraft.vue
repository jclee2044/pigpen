<script setup lang="ts">
import { ref } from 'vue'
import { draftLimit } from '../composables/useDictation'
defineOptions({ inheritAttrs: false })
const draft = defineModel<string>({ required: true })
const input = ref<HTMLTextAreaElement>()
defineExpose({ input })

function sendOnEnter(event: KeyboardEvent) {
  // Safari can report the Enter used to confirm an IME candidate as key code 229.
  if (event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  const field = event.currentTarget as HTMLTextAreaElement
  field.form?.requestSubmit()
}
</script>

<template>
  <div class="draft-field">
    <!-- Mirror the wrapped text to size the row, including a trailing blank line. -->
    <div class="draft-size" aria-hidden="true">{{ draft + '\u200b' }}</div>
    <textarea ref="input" v-bind="$attrs" v-model="draft" rows="1" :maxlength="draftLimit" autocomplete="off"
      enterkeyhint="send" placeholder="Ask anything…" @keydown.enter="sendOnEnter"></textarea>
  </div>
</template>

<style scoped>
.draft-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: 1;
  min-width: 0;
}
.draft-size, textarea {
  grid-area: 1 / 1;
  padding: 10px 0 10px 10px;
  border: 0;
  font-size: 16px;
  line-height: 20px;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.draft-size {
  visibility: hidden;
  overflow: hidden;
  max-height: clamp(4.5rem, calc(var(--chat-height, 100svh) - 13rem), 50svh);
}
textarea {
  height: 100%;
  min-height: 0;
  background: transparent;
  border-radius: 18px;
  outline: none;
  box-shadow: none;
  resize: none;
}
textarea::placeholder { color: var(--muted); font-size:14px; white-space:nowrap; text-overflow:ellipsis }
</style>
