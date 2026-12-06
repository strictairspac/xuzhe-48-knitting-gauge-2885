<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { canDeliver, otherVersion, patternVersions, pieceNames, pieceOrder, swapDecision, verifiedPieces } from '../domain/swap'
import { useWorkspace, workspace } from '../store'
import type { CheckRecord, PieceSide, Tone } from '../core/types'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const selected = ref('')
const note = ref('')
const error = ref('')
const swapError = ref('')
const swapNote = ref('')
const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed(() => app.state.handoffs.find(item => item.runId === run.value?.id))
const swap = computed(() => app.state.swap)
const verified = computed(() => verifiedPieces(swap.value))
const target = computed(() => patternVersions[swap.value.version])
const alternate = computed(() => patternVersions[otherVersion(swap.value.version)])
const ready = computed(() => canDeliver(swap.value))
const log = computed(() => [...swap.value.checks].reverse())
const missing = computed(() => pieceOrder.filter(piece => !verified.value[piece]).map(piece => pieceNames[piece]))
function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
}
function pieceHint(piece: PieceSide) {
  return piece === 'left' ? swapDecision.left : swapDecision.right
}
function check(piece: PieceSide) {
  swapError.value = ''
  swapNote.value = ''
  const message = workspace.swapCheck(piece)
  if (message) swapNote.value = message
}
function late() {
  swapError.value = ''
  swapNote.value = ''
  const message = workspace.swapCheck('left', otherVersion(swap.value.version))
  if (message) swapNote.value = message
}
function switchTo() {
  swapNote.value = ''
  swapError.value = workspace.swapSwitch(otherVersion(swap.value.version))
}
function handOver() {
  swapNote.value = ''
  swapError.value = workspace.swapDeliver()
}
function recordTone(check: CheckRecord): Tone {
  if (check.stale) return 'warn'
  if (check.epoch !== swap.value.epoch || check.version !== swap.value.version) return 'neutral'
  return 'good'
}
function recordLabel(check: CheckRecord) {
  if (check.stale) return '旧版晚到 · 不抵新版'
  if (check.epoch !== swap.value.epoch || check.version !== swap.value.version) return '换版前 · 已归档'
  return '有效 · 计入'
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="先完成前片换版定型、两片同版验齐，再签发演算交接凭证。" />
    <div class="swap-grid">
      <section class="panel">
        <div class="actions"><h2>前片换版定型</h2><StatusPill :tone="'good'">{{ target.label }} · 各宽 {{ target.width }} cm</StatusPill></div>
        <p>{{ swapDecision.reason }}</p>
        <ul class="inline-list">
          <li>{{ swapDecision.right }}</li>
          <li>{{ swapDecision.left }}</li>
        </ul>
        <div class="actions action-row">
          <AppButton :disabled="app.state.role !== 'reviewer' || Boolean(swap.deliveredAt)" @click="switchTo">改按{{ alternate.label }} {{ alternate.width }} cm</AppButton>
          <small>换版后本代验片重算，已验记录归档；旧版晚到的验片记录不抵新版。</small>
        </div>
      </section>
      <section class="panel">
        <h2>验片登记</h2>
        <div class="piece-list">
          <div v-for="piece in pieceOrder" :key="piece" class="piece-row">
            <div class="piece-copy">
              <strong>{{ pieceNames[piece] }}</strong>
              <small>{{ pieceHint(piece) }}</small>
              <small v-if="verified[piece]">已验 · {{ rowTime(verified[piece]!.at) }}</small>
            </div>
            <StatusPill :tone="verified[piece] ? 'good' : 'neutral'">{{ verified[piece] ? '已验' : '待验' }}</StatusPill>
            <AppButton :disabled="app.state.role === 'reader' || Boolean(swap.deliveredAt)" @click="check(piece)">{{ verified[piece] ? '重试登记' : '登记验片' }}</AppButton>
          </div>
        </div>
        <div class="actions action-row">
          <AppButton :disabled="app.state.role === 'reader' || Boolean(swap.deliveredAt)" @click="late">模拟旧版验片结果晚到</AppButton>
          <small>登记重试不重复算件；中断后恢复，已验的片保留。</small>
        </div>
        <p v-if="swapNote" class="feedback" role="status">{{ swapNote }}</p>
      </section>
      <section class="panel">
        <h2>验片记录</h2>
        <ul class="check-log">
          <li v-for="check in log" :key="check.key">
            <span>{{ pieceNames[check.piece] }} · {{ patternVersions[check.version].label }} {{ patternVersions[check.version].width }} cm · 第 {{ check.epoch }} 代</span>
            <small>{{ check.at ? rowTime(check.at) : '换版前' }}</small>
            <StatusPill :tone="recordTone(check)">{{ recordLabel(check) }}</StatusPill>
          </li>
        </ul>
        <div class="actions"><h2>交货</h2><StatusPill :tone="swap.deliveredAt ? 'good' : ready ? 'good' : 'neutral'">{{ swap.deliveredAt ? '已交货' : ready ? '验齐可交货' : '待验齐' }}</StatusPill></div>
        <p v-if="swap.deliveredAt" class="signed-note">两片同版验齐，已交货。<br /><small>{{ rowTime(swap.deliveredAt) }}</small></p>
        <p v-else-if="!ready">两片须同版验齐才交货，还缺：{{ missing.join('、') }}。</p>
        <div class="actions action-row">
          <AppButton primary :disabled="app.state.role !== 'reviewer' || !ready || Boolean(swap.deliveredAt)" @click="handOver">两片验齐交货</AppButton>
        </div>
        <p v-if="swapError" class="feedback" role="alert">{{ swapError }}</p>
      </section>
    </div>
    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <strong>{{ row.scenario }}</strong><small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
          </button>
        </div></section>
        <section class="panel">
          <div class="actions"><h2>交接凭证</h2><StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill></div>
          <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }}</small></p>
          <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
          <div class="actions action-row">
            <AppButton v-if="!signed" primary :disabled="app.state.role !== 'reviewer'" @click="error = workspace.sign(run.id, note)">{{ meta.handoff }}</AppButton>
            <AppButton :disabled="!signed || app.state.role === 'reader'" @click="exportHandoff(run, signed)">导出凭证</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-if="!signed && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
        </section>
      </div>
      <ResultPanel :result="run.result" />
    </div>
    <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
  </main>
</template>
