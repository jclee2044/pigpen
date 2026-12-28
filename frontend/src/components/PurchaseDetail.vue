<script setup lang="ts">
import { photoTypes } from '../lib/libraryPhoto'
import { uploadPhoto } from '../api/photoUpload'
import { computed, ref, useId } from 'vue'
import AppDialog from './AppDialog.vue'
import AppIcon from './AppIcon.vue'
import AppLoading from './AppLoading.vue'
import PurchaseImageViewer from './PurchaseImageViewer.vue'
import type { Attachment, Purchase } from '../api/models'
import { attachmentImageUrl, prepareAttachment, removeAttachment, uploadAttachment } from '../api/attachments'
import { getScan } from '../api/receipts'
import { exactMoney, money } from '../lib/money'
import { useSubmission } from '../lib/submission'
import { activeUser, mutate, pullChanges, rows, state } from '../state/household'

const props = defineProps<{ purchase: Purchase }>()
const emit = defineEmits<{ close: []; edit: [] }>()
const attachmentsHeading = useId()
const attachments = computed(() => rows('attachments').filter(image => image.purchase_id === props.purchase.id))
const purchaser = computed(() => rows('users').find(user => user.id === props.purchase.purchaser_id)?.name)
const category = computed(() => rows('categories').find(item => item.id === props.purchase.category_id)?.name)
const displayedAmount = computed(() => attachments.value.some(image => image.receipt_scan_id)
  ? exactMoney(props.purchase.amount_minor) : money(props.purchase.amount_minor))
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const displayedDate = computed(() => dateFormat.format(new Date(props.purchase.transaction_date + 'T00:00:00Z')))
const { saving, error, retryId, run } = useSubmission()
const viewing = ref<Attachment>()
const retentionBusy = ref(false)
const uploadInput = ref<HTMLInputElement>()
const pending = ref<{ file: File; form: FormData }[]>([])
const uploading = ref(false)
const attachmentError = ref('')
const removing = ref<string>()

async function retention(image: Attachment, event: Event) {
  const input = event.target as HTMLInputElement
  const keep = input.checked
  if (!image.receipt_scan_id) return
  if (!keep && image.expires_at && new Date(image.expires_at) <= new Date()
    && !confirm('This photo is past its expiry date and will be deleted. Continue?')) {
    input.checked = true
    return
  }
  retentionBusy.value = true
  attachmentError.value = ''
  try {
    const scan = await getScan(image.receipt_scan_id)
    await mutate('receipt.retention', { expected_revision: scan.revision, keep_indefinitely: keep }, scan.id)
  } catch (cause) {
    attachmentError.value = cause instanceof Error ? cause.message : 'Could not change retention'
    input.checked = !keep
  } finally {
    retentionBusy.value = false
  }
}

async function remove() {
  if (!confirm('Delete this purchase? It will be removed from spending totals.')) return
  await run(() => mutate('purchase.delete', { expected_revision: props.purchase.revision }, props.purchase.id), () => emit('close'))
}

function openImage(image: Attachment, event: MouseEvent) {
  (event.currentTarget as HTMLButtonElement).focus()
  viewing.value = image
}

function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const actor = activeUser.value
  attachmentError.value = ''
  if (!actor) return
  const files = Array.from(input.files ?? [])
  pending.value = []
  pending.value = files.map(file => ({ file, form: prepareAttachment(file, actor.id) }))
}

async function upload() {
  if (!pending.value.length || !state.online || uploading.value) return
  uploading.value = true
  attachmentError.value = ''
  try {
    for (const item of pending.value.slice()) {
      await uploadPhoto(item.file, photo => {
        item.file = photo
        item.form.set('file', photo)
        return uploadAttachment(props.purchase.id, item.form)
      })
      await pullChanges()
      pending.value.shift()
    }
  } catch (cause) {
    attachmentError.value = cause instanceof Error ? cause.message : 'Could not upload image'
  } finally {
    uploading.value = false
    if (!pending.value.length && uploadInput.value) {
      uploadInput.value.value = ''
    }
  }
}

async function deleteImage(image: Attachment) {
  const actor = activeUser.value
  if (!actor || removing.value || !confirm('Remove this attachment?')) return
  removing.value = image.id
  attachmentError.value = ''
  try {
    await removeAttachment(image.id, image.revision, actor.id)
    await pullChanges()
    uploadInput.value?.focus()
  } catch (cause) {
    attachmentError.value = cause instanceof Error ? cause.message : 'Could not remove attachment'
  } finally {
    removing.value = undefined
  }
}
</script>

<template>
  <AppDialog centered pinned-header :title="purchase.item" header-title="Purchase details" @close="emit('close')">
    <template #actions>
      <button type="button" class="icon-button edit-purchase" aria-label="Edit purchase" title="Edit purchase"
        :disabled="!state.online || saving || !!retryId" @click="emit('edit')">
        <AppIcon name="edit" />
      </button>
      <button type="button" class="icon-button remove-action"
        :aria-label="retryId ? 'Retry saved submission' : 'Delete purchase'"
        :title="retryId ? 'Retry saved submission' : 'Delete purchase'"
        :disabled="!state.online || saving" @click="remove">
        <AppIcon :name="retryId ? 'sync' : 'trash'" />
      </button>
    </template>
    <AppLoading v-if="saving" compact />
    <div class="purchase-summary">
      <h3>{{ purchase.item }}</h3>
      <strong>{{ displayedAmount }}</strong>
    </div>
    <dl class="purchase-facts">
      <div v-if="purchase.merchant"><dt><AppIcon name="store" /><span class="sr-only">Merchant</span></dt><dd>{{ purchase.merchant }}</dd></div>
      <div><dt><AppIcon name="budget" /><span class="sr-only">Date</span></dt><dd><time :datetime="purchase.transaction_date">{{ displayedDate }}</time></dd></div>
      <div v-if="category"><dt><AppIcon name="tag" /><span class="sr-only">Category</span></dt><dd>{{ category }}</dd></div>
      <div v-if="purchaser"><dt><AppIcon name="person" /><span class="sr-only">Purchaser</span></dt><dd>{{ purchaser }}</dd></div>
    </dl>
    <section v-if="purchase.description || purchase.category_explanation" class="purchase-description">
      <template v-if="purchase.description">
        <h3>Description</h3>
        <p>{{ purchase.description }}</p>
      </template>
      <template v-if="purchase.category_explanation">
        <h3>Category explanation</h3>
        <p>{{ purchase.category_explanation }}</p>
      </template>
    </section>
    <p v-if="purchase.request_id" class="notice">Linked to an approved household request. Approval history is preserved.</p>
    <p v-if="purchase.bill_id" class="notice">Recorded payment for a monthly bill.</p>
    <div v-if="error" class="notice error" role="alert">{{ error }}</div>
    <section class="purchase-attachments" :aria-labelledby="attachmentsHeading">
      <form class="attachment-form" @submit.prevent="upload">
        <div class="attachment-heading">
          <h3 :id="attachmentsHeading">Attachments</h3>
          <label class="attachment-picker icon-button" title="Add attachments">
            <AppIcon name="paperclip" />
            <input ref="uploadInput" type="file" multiple :accept="photoTypes"
              aria-label="Attach receipt or bank screenshot" :disabled="!state.online || uploading" @change="choose" />
          </label>
        </div>
        <div v-if="pending.length" class="attachment-selection">
          <span>{{ pending.length === 1 ? pending[0]?.file.name : pending.length + ' images selected' }}</span>
          <button class="button small" :disabled="!state.online || uploading">
            {{ uploading ? 'Uploading…' : pending.length === 1 ? 'Upload image' : 'Upload images' }}
          </button>
        </div>
      </form>
      <div v-if="attachmentError" class="notice error" role="alert">{{ attachmentError }}</div>
      <div v-if="attachments.length" class="attachment-grid" :class="{ 'single-attachment': attachments.length === 1 }">
        <article v-for="image in attachments" :key="image.id" class="purchase-image">
          <div v-if="image.expired_at" class="expired-image">Receipt photo expired</div>
          <button v-else type="button" class="image-thumbnail" :aria-label="'View image: ' + image.filename" @click="openImage(image, $event)">
            <img :src="attachmentImageUrl(image.id)" :alt="image.filename" loading="lazy" />
          </button>
          <div class="attachment-details">
            <div class="attachment-caption">
              <span v-if="image.expired_at" class="image-filename" :title="image.filename">{{ image.filename }}</span>
              <button v-else type="button" class="image-filename" :title="image.filename" @click="openImage(image, $event)">{{ image.filename }}</button>
              <small>{{ Math.ceil(image.byte_size / 1024) }} KB</small>
            </div>
            <button type="button" class="icon-button remove-action" :aria-label="'Remove attachment: ' + image.filename"
              title="Remove attachment" :disabled="!state.online || !!removing" @click="deleteImage(image)">
              <AppIcon name="trash" />
            </button>
          </div>
          <div v-if="image.receipt_scan_id && !image.expired_at" class="attachment-retention">
            <label class="check-label"><input type="checkbox" :checked="image.keep_indefinitely"
              :disabled="retentionBusy || !state.online" @change="retention(image, $event)" /> Keep photo indefinitely</label>
            <small v-if="!image.keep_indefinitely && image.expires_at">Photo expires {{ new Date(image.expires_at).toLocaleDateString() }}.</small>
          </div>
        </article>
      </div>
    </section>
  </AppDialog>
  <PurchaseImageViewer v-if="viewing" :src="attachmentImageUrl(viewing.id)" :filename="viewing.filename" @close="viewing = undefined" />
</template>

<style scoped>
.edit-purchase{background:var(--blush);color:var(--rose)}
.edit-purchase svg,.remove-action svg,.attachment-picker svg{width:19px;height:19px}
.remove-action:hover{color:var(--danger)}
.purchase-summary{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:6px 12px;padding:14px 16px;border-radius:15px;background:var(--selected)}
.purchase-summary h3,.purchase-summary strong{font:400 clamp(21px,4.5vw,30px)/1.15 Georgia,'Times New Roman',serif;letter-spacing:-.035em}
.purchase-summary h3{flex:1 1 8rem;min-width:0;overflow-wrap:anywhere;margin:0}
.purchase-summary strong{margin-inline-start:auto;color:var(--rose);font-size:clamp(25px,5vw,36px);font-variant-numeric:lining-nums tabular-nums;white-space:nowrap}
.purchase-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:15px 0 17px;padding-inline:4px;font-size:14px}
.purchase-facts div{display:flex;align-items:flex-start;gap:8px;min-width:0}
.purchase-facts dt{color:var(--muted)}
.purchase-facts dd{margin:0;overflow-wrap:anywhere}
.purchase-facts svg{display:block;width:17px;height:17px}
.purchase-description{background:var(--paper);border:1px solid var(--line);border-radius:13px;padding:12px 14px;margin-bottom:10px}
.purchase-description h3,.attachment-heading h3{margin:0;font-size:14px}
.purchase-description h3:not(:first-child){margin-top:12px}
.purchase-description p{margin:4px 0 0;color:var(--ink);font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
.purchase-attachments{border-top:1px solid var(--line)}
.attachment-form{gap:0}
.attachment-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}
.attachment-picker{position:relative;cursor:pointer}
.attachment-picker input{position:absolute;inset:0;width:100%;height:100%;padding:0;opacity:0;cursor:inherit}
.attachment-picker:has(:focus-visible){outline:3px solid var(--focus);outline-offset:2px}
.attachment-picker:has(:disabled){opacity:.55;cursor:not-allowed}
.attachment-selection{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;font-size:13px}
.attachment-selection span{overflow-wrap:anywhere;min-width:0}
.attachment-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:10px}
.single-attachment{grid-template-columns:minmax(0,180px);justify-content:center}
.purchase-image{min-width:0;border:1px solid var(--line);border-radius:12px;background:var(--paper);padding:6px}
.image-thumbnail{display:block;width:100%;padding:0;border:0;border-radius:8px;background:var(--selected);cursor:zoom-in}
.purchase-image img{display:block;width:100%;height:120px;object-fit:contain;border-radius:8px}
.expired-image{display:grid;place-items:center;min-height:60px;padding:6px;background:var(--selected);color:var(--muted);text-align:center;font-size:12px;border-radius:8px}
.attachment-details{display:flex;align-items:center;justify-content:space-between;gap:2px}
.attachment-caption{min-width:0;padding-inline-start:4px;display:grid}
.image-filename{display:block;min-width:0;padding:0;border:0;background:transparent;color:var(--rose);text-align:start;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;font-weight:700}
.attachment-details button.remove-action{flex:none;padding:0}
.attachment-retention{border-top:1px solid var(--line);padding:5px 4px}
.attachment-retention label{min-height:44px;font-size:12px;gap:6px}
.attachment-retention input{flex:none}
</style>
