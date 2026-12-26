<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Category } from '../api/models'
import { monthCategories, monthRevision, OTHER_CATEGORY_ID } from '../lib/categoryMonths'
import { useSubmission } from '../lib/submission'
import { activeUser, categoriesById, mutate, rows, state } from '../state/household'
import AppDialog from './AppDialog.vue'
import AppLoading from './AppLoading.vue'
import CategoryDeleteDialog from './CategoryDeleteDialog.vue'

const props = defineProps<{month:string; category?:Category; sharedOnly?:boolean; parentCategory?:Category}>()
const emit = defineEmits<{close:[]}>()
const { saving, error, retryId, run } = useSubmission()
const revision = monthRevision(state.records, props.month)
const name = ref(props.category?.name ?? '')
const allows = ref(props.category?.allows_subcategories ?? false)
const deleting = ref(false)
const categories = computed(() => monthCategories(state.records, props.month))
const included = computed(() => new Set(categories.value.map(c => c.id)))
const canDelete = computed(() => !!props.category && included.value.has(props.category.id)
  && (!props.category.owner_id || props.category.owner_id === activeUser.value?.id)
  && !(props.category.kind === 'personal' && !props.category.parent_id))
const hasChildren = computed(() => !!props.category && rows('categories').some(c => c.parent_id === props.category?.id))

const sharedParents = computed(() => categories.value.filter(c => !c.parent_id && c.kind === 'expense' && c.allows_subcategories))
const personal = computed(() => categories.value.find(c => !c.parent_id && c.kind === 'personal' && c.owner_id === activeUser.value?.id))
const placement = ref<'shared'|'sharedChild'|'personal'>(props.parentCategory?.kind === 'personal'
  ? 'personal' : props.parentCategory ? 'sharedChild' : 'shared')
const sharedParentId = ref('')
const parent = computed(() => {
  if (props.parentCategory) return props.parentCategory
  if (placement.value === 'personal') return personal.value
  if (placement.value === 'shared') return undefined
  return sharedParents.value.length === 1
    ? sharedParents.value[0] : sharedParents.value.find(c => c.id === sharedParentId.value)
})
const canChoose = computed(() => !props.category && !props.parentCategory && !props.sharedOnly
  && (sharedParents.value.length > 0 || !!personal.value))
const canAllowChildren = computed(() => props.category
  ? props.category.kind === 'expense' && !props.category.parent_id : placement.value === 'shared')

const matches = computed(() => {
  const query = name.value.trim().toLocaleLowerCase()
  if (!query || props.category) return []
  return rows('categories').filter(c => c.id !== OTHER_CATEGORY_ID && !included.value.has(c.id)
    && (!props.sharedOnly || (!c.parent_id && c.kind !== 'personal'))
    && (!c.owner_id || c.owner_id === activeUser.value?.id)
    && (!props.parentCategory || c.parent_id === props.parentCategory.id)
    && c.name.toLocaleLowerCase().includes(query)).slice(0, 8)
})
async function reuse(id:string) {
  await run(() => mutate('category.include', {
    month: props.month, included: true, expected_revision: revision,
  }, id), () => emit('close'))
}
async function save() {
  await run(() => {
    if (props.category) return mutate('category.update', {
      name: name.value, active: props.category.active, expected_revision: props.category.revision,
      ...(canAllowChildren.value ? {allows_subcategories: allows.value} : {}),
    }, props.category.id)
    const selected = parent.value
    if (placement.value !== 'shared' && !selected) throw new Error('Choose a parent category.')
    return mutate('category.create', {
      month: props.month, month_revision: revision, name: name.value,
      kind: selected?.kind === 'personal' ? 'personal' : 'expense',
      owner_id: selected?.owner_id ?? null, parent_id: selected?.id ?? null,
      allows_subcategories: !selected && allows.value,
    })
  }, () => emit('close'))
}
</script>

<template>
  <CategoryDeleteDialog v-if="deleting && category" :category="category" :month="month" @close="deleting=false" @deleted="emit('close')" />
  <AppDialog v-else :title="category ? 'Edit category' : parentCategory ? 'Add subcategory' : sharedOnly ? 'Add shared category' : 'Add category'" @close="emit('close')">
    <AppLoading v-if="saving" compact />
    <form @submit.prevent="save">
      <div v-if="error" class="notice error" role="alert">{{ error }}</div>
      <fieldset :disabled="saving || !!retryId">
        <label>Category name<input v-model="name" required maxlength="200" /></label>
        <div v-if="matches.length" class="existing-categories">
          <strong>Use an existing category</strong>
          <button v-for="match in matches" :key="match.id" type="button" class="button small" @click="reuse(match.id)">
            Add {{ match.name }}<span v-if="match.parent_id"> under {{ categoriesById.get(match.parent_id)?.name }}</span>
          </button>
        </div>
        <fieldset v-if="canChoose" class="placements">
          <legend>Category type</legend>
          <label>
            <input v-model="placement" type="radio" name="placement" value="shared" />
            <span>Shared category<small>Has its own monthly budget.</small></span>
          </label>
          <label v-if="sharedParents.length">
            <input v-model="placement" type="radio" name="placement" value="sharedChild" />
            <span>Shared subcategory
              <small v-if="sharedParents.length === 1">Uses the {{ sharedParents[0]?.name }} budget.</small>
              <small v-else>Uses another shared category’s budget.</small>
            </span>
          </label>
          <label v-if="personal">
            <input v-model="placement" type="radio" name="placement" value="personal" />
            <span>Personal subcategory<small>Uses the {{ personal.name }} budget.</small></span>
          </label>
        </fieldset>
        <p v-if="parentCategory">Spending counts toward the <strong>{{ parentCategory.name }}</strong> budget.</p>
        <label v-else-if="placement === 'sharedChild' && sharedParents.length > 1">Parent category
          <select v-model="sharedParentId" required aria-label="Parent category">
            <option value="" disabled>Choose a shared category</option>
            <option v-for="c in sharedParents" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <div v-if="canAllowChildren">
          <label class="check-label"><input v-model="allows" type="checkbox" :disabled="hasChildren" />Allow subcategories</label>
          <p v-if="hasChildren">This category already has subcategories.</p>
          <p v-else-if="allows">Subcategories share this budget.</p>
        </div>
      </fieldset>
      <div class="category-actions">
        <button class="button primary" :disabled="saving">{{ saving ? 'Saving…' : retryId ? 'Retry saved submission' : 'Save category' }}</button>
        <button v-if="canDelete" type="button" class="button danger" :disabled="saving || !!retryId || !state.online" @click="deleting=true">Remove</button>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
form,fieldset{grid-template-columns:minmax(0,1fr)}
.placements,.category-actions,.existing-categories{display:grid;gap:8px}
legend,.existing-categories{font-size:13px;font-weight:700}
legend{padding:0 0 8px}
.placements label{grid-template-columns:auto minmax(0,1fr);align-items:center;gap:12px;padding:12px;border:1px solid var(--field-line);border-radius:12px;background:var(--paper);font-size:15px;cursor:pointer}
.placements label:has(:checked){background:var(--selected);border-color:var(--rose);box-shadow:inset 0 0 0 1px var(--rose);color:var(--rose-dark)}
.placements input{width:20px;height:20px;min-height:0;margin:0;padding:0;accent-color:var(--rose)}
small,p{display:block;font-size:13px;font-weight:400;line-height:1.4;color:var(--ink);overflow-wrap:anywhere;margin:0}
small{margin-top:3px}
.check-label{min-height:44px;cursor:pointer}
.existing-categories .button{display:block;white-space:normal;overflow-wrap:anywhere}
</style>
