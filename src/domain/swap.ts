import type { CheckRecord, PatternVersion, PieceSide, SwapState } from '../core/types'

export const patternVersions: Record<PatternVersion, { label: string; width: number }> = {
  v20: { label: '旧版', width: 20 },
  v21: { label: '新版', width: 21 },
}

export const pieceNames: Record<PieceSide, string> = { left: '左前片', right: '右前片' }
export const pieceOrder: PieceSide[] = ['left', 'right']

// 师傅决策：客人两版都认，店里想这件就用上新尺寸；左片能拆开重做，返工可行，故定新版。
export const swapDecision = {
  version: 'v21' as PatternVersion,
  right: '右前片还没动过，直接照新版纸样 21 厘米定型。',
  left: '左前片已按旧版 20 厘米定型，拆开重做，按新版 21 厘米重新定型。',
  reason: '旧版两片各宽 20 厘米、新版各宽 21 厘米，客人两版都认。店里想省左片返工、也想这件就用新尺寸，二者冲突时取新版：左片可拆开重做，返工可行，这件起就用 21 厘米新尺寸。两片必须同版验齐才交货。',
}

export function otherVersion(version: PatternVersion): PatternVersion {
  return version === 'v21' ? 'v20' : 'v21'
}

// 初始状态：左片在旧版代次（epoch 0）已验过；换新版后进入 epoch 1，旧记录归档不抵新版。
export function initialSwap(): SwapState {
  return {
    version: swapDecision.version,
    epoch: 1,
    checks: [
      { key: checkKey(0, 'v20', 'left'), piece: 'left', version: 'v20', epoch: 0, at: '', stale: false },
    ],
    deliveredAt: '',
  }
}

// 幂等键由 代次+版本+片 决定：同一片同一代次的登记重试天然同键，不重复算件。
export function checkKey(epoch: number, version: PatternVersion, piece: PieceSide) {
  return epoch + ':' + version + ':' + piece
}

// 当前版本、当前代次下各片的有效验片记录（换版前的旧代次记录与晚到的旧版记录都不算）。
export function verifiedPieces(swap: SwapState): Record<PieceSide, CheckRecord | undefined> {
  const found: Record<PieceSide, CheckRecord | undefined> = { left: undefined, right: undefined }
  for (const check of swap.checks) {
    if (!check.stale && check.version === swap.version && check.epoch === swap.epoch) found[check.piece] = check
  }
  return found
}

export function canDeliver(swap: SwapState): boolean {
  const verified = verifiedPieces(swap)
  return Boolean(verified.left && verified.right)
}

export type CheckOutcome = 'recorded' | 'duplicate' | 'stale'

// 登记一片验片记录。重试（同键或同片同代次）不重复算件；旧版记录晚到只留档，不抵新版。
export function registerCheck(
  swap: SwapState,
  input: { piece: PieceSide; version: PatternVersion; at: string },
): { next: SwapState; outcome: CheckOutcome } {
  if (swap.deliveredAt) return { next: swap, outcome: 'duplicate' }
  const key = checkKey(swap.epoch, input.version, input.piece)
  if (swap.checks.some(check => check.key === key)) return { next: swap, outcome: 'duplicate' }
  if (input.version !== swap.version) {
    const late: CheckRecord = { key, piece: input.piece, version: input.version, epoch: swap.epoch, at: input.at, stale: true }
    return { next: { ...swap, checks: [...swap.checks, late] }, outcome: 'stale' }
  }
  if (verifiedPieces(swap)[input.piece]) return { next: swap, outcome: 'duplicate' }
  const record: CheckRecord = { key, piece: input.piece, version: input.version, epoch: swap.epoch, at: input.at, stale: false }
  return { next: { ...swap, checks: [...swap.checks, record] }, outcome: 'recorded' }
}

// 换版：代次 +1，旧代次记录全部归档（留在 checks 里但不再计入），未交货才可换。
export function switchVersion(swap: SwapState, version: PatternVersion): SwapState {
  if (swap.deliveredAt || version === swap.version) return swap
  return { ...swap, version, epoch: swap.epoch + 1 }
}

export function deliver(swap: SwapState, at: string): { next: SwapState; error: string } {
  if (swap.deliveredAt) return { next: swap, error: '本件已交货。' }
  if (!canDeliver(swap)) {
    const verified = verifiedPieces(swap)
    const missing = pieceOrder.filter(piece => !verified[piece]).map(piece => pieceNames[piece])
    return { next: swap, error: '两片须同版验齐才交货，还缺：' + missing.join('、') + '。' }
  }
  return { next: { ...swap, deliveredAt: at }, error: '' }
}
