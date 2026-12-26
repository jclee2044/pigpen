<script setup lang="ts">
const props = defineProps<{ name: string }>()
const paths: Record<string,string> = {
 lock:"M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M8 10V7a4 4 0 1 1 8 0v3M12 14v3",
 unlock:"M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M14 10V6a4 4 0 0 1 8 0v1M12 14v3",
 wheel:"M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9M12 8a4 4 0 1 0 .01 0M12 3v5M15.8 13.2l4.75 1.55M9.65 15.25l-2.9 4.05",
 sliders:"M3 7h5m5 0h8M3 17h9m5 0h4M10.5 4.5a2.5 2.5 0 1 0 .01 0M14.5 14.5a2.5 2.5 0 1 0 .01 0",
 undo:"M3 9h12a6 6 0 1 1 0 12h-4 M8 4l-5 5 5 5",
 pig:"M5 10C6 6 10 5 14 6L18 4v4q2 1 2 4h2v4h-3l-2 2v3h-3v-2H9v2H6v-4q-3-2-2-7H2Q0 10 1 8 M15.75 11h.5M9 8.5q1.5-.5 3 0",
 basket:"M3 10h18l-2 10H5zM8 10l3-6M16 10l-3-6M10 14v2M14 14v2",
 gas:"M3 21h11M5 21V4h8v17M5 11h8M13 14h2a2 2 0 0 1 2 2v1a2 2 0 0 0 4 0V9l-4-4M18 6v4h3",
 wallet:"M4 7h15v13H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2l12-2v4M21 11h-6v5h6z",
 trash:'M3 6h18M9 6V3h6v3m4 0-1 14H6L5 6m5 4v6m4-6v6',
 paperclip:'m21 11-8.7 8.7a5 5 0 0 1-7.1-7.1l9.2-9.2a3.3 3.3 0 0 1 4.7 4.7l-9.2 9.2a1.6 1.6 0 0 1-2.3-2.3l8.5-8.5',
 store:'M3 10l2-6h14l2 6v2a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0A2.25 2.25 0 0 1 3 12Zm2 4v6h14v-6M10 20v-4h4v4',
 tag:'M3 3h8l10 10-8 8L3 11V3Zm4 4h.01',
 person:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-9a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
 microphone:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 9v2a7 7 0 0 0 14 0V9M12 18v4M8.5 22h7',
 waveform:'M3 10v4M9 3v18M15 5v14M21 10v4',
 send:'M12 20V4M5 11l7-7 7 7',
 hangup:'M2 14c0-6 20-6 20 0v3h-5l-1-3a14 14 0 0 0-8 0l-1 3H2Z',
 comments:'M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5a9.5 9.5 0 0 1 19 0ZM7 9h10M7 13h7',
 profiles:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
 home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z', receipt:'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6',
 budget:'M3 5h18v16H3ZM3 10h18M8 2v6M16 2v6M8 15h8M12 12v6', heart:'M20.8 4.6c-2.4-2.2-6-1.5-8.8 1.4C9.2 3.1 5.6 2.4 3.2 4.6-2 9.5 5.9 17 12 21c6.1-4 14-11.5 8.8-16.4Z',
 shield:'m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6ZM8 12l3 3 5-6', bell:'M18 8a6 6 0 0 0-12 0c0 8-3 8-3 9h18c0-1-3-1-3-9M10 21h4',
 settings:'m9.5 3-.5 2-2 .9-1.8-.6-2.5 4.3 1.5 1.4v2l-1.5 1.4 2.5 4.3 1.8-.6 2 .9.5 2h5l.5-2 2-.9 1.8.6 2.5-4.3-1.5-1.4v-2l1.5-1.4-2.5-4.3-1.8.6-2-.9-.5-2Zm5.5 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0', edit:'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4Z', plus:'M12 4v16M4 12h16', arrow:'m9 5 7 7-7 7', check:'m5 12 4 4L19 6', close:'m6 6 12 12M6 18 18 6', sync:'M20 8a8 8 0 0 0-14-3L3 8m0-5v5h5M4 16a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
}
</script>
<template><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[props.name] || paths.home" /></svg></template>
