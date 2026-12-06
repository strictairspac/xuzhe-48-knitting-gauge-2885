import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canDeliver,
  checkKey,
  deliver,
  initialSwap,
  otherVersion,
  registerCheck,
  switchVersion,
  verifiedPieces,
} from '../src/domain/swap.ts'
import type { SwapState } from '../src/core/types.ts'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 6, 13, 30 + minute)).toISOString()

// 模拟验片中断后恢复：状态经 JSON 序列化往返（等同 localStorage 存取）。
function restore(swap: SwapState): SwapState {
  return JSON.parse(JSON.stringify(swap))
}

test('师傅决策：选新版 21cm，右片照新版定型，左片拆开重做', () => {
  const swap = initialSwap()
  assert.equal(swap.version, 'v21')
  assert.equal(otherVersion(swap.version), 'v20')
})

test('初始时左片的旧版验片记录不抵新版，两片都待验', () => {
  const swap = initialSwap()
  const verified = verifiedPieces(swap)
  assert.equal(verified.left, undefined)
  assert.equal(verified.right, undefined)
  assert.equal(canDeliver(swap), false)
  assert.equal(swap.checks.length, 1) // 旧版记录留档可查
})

test('两片都按当前版验齐才交货，缺一片不行', () => {
  let swap = initialSwap()
  let result = deliver(swap, at(10))
  assert.match(result.error, /左前片、右前片|右前片、左前片/)
  assert.equal(result.next.deliveredAt, '')

  swap = registerCheck(swap, { piece: 'right', version: 'v21', at: at(1) }).next
  assert.equal(verifiedPieces(swap).right?.piece, 'right')
  result = deliver(swap, at(10))
  assert.match(result.error, /左前片/)

  swap = registerCheck(swap, { piece: 'left', version: 'v21', at: at(2) }).next
  assert.equal(canDeliver(swap), true)
  result = deliver(swap, at(10))
  assert.equal(result.error, '')
  assert.equal(result.next.deliveredAt, at(10))
})

test('登记重试不重复算件：同键或同片同代次重复登记都只算一件', () => {
  let swap = initialSwap()
  swap = registerCheck(swap, { piece: 'right', version: 'v21', at: at(1) }).next
  const before = swap.checks.length

  const retrySameKey = registerCheck(swap, { piece: 'right', version: 'v21', at: at(2) })
  assert.equal(retrySameKey.outcome, 'duplicate')
  assert.equal(retrySameKey.next.checks.length, before)
  assert.equal(restore(retrySameKey.next).checks.length, before)

  const stillOne = verifiedPieces(swap)
  assert.equal(stillOne.right?.key, checkKey(1, 'v21', 'right'))
})

test('换版后晚到的旧版验片记录留档但不抵新版', () => {
  let swap = initialSwap()
  const late = registerCheck(swap, { piece: 'left', version: 'v20', at: at(3) })
  assert.equal(late.outcome, 'stale')
  swap = late.next
  assert.equal(swap.checks.at(-1)?.stale, true)
  assert.equal(verifiedPieces(swap).left, undefined) // 左片仍算未验
  assert.equal(canDeliver(swap), false)
})

test('换版递增代次，旧代次已验记录归档，需按新版重验', () => {
  let swap = initialSwap()
  swap = registerCheck(swap, { piece: 'left', version: 'v21', at: at(1) }).next
  swap = registerCheck(swap, { piece: 'right', version: 'v21', at: at(2) }).next
  assert.equal(canDeliver(swap), true)

  swap = switchVersion(swap, 'v20')
  assert.equal(swap.version, 'v20')
  assert.equal(swap.epoch, 2)
  assert.equal(canDeliver(swap), false) // 新代次两片都待验
  assert.equal(swap.checks.length, 3) // 旧记录全部留档

  // 换版后晚到的新版（上一版）记录同样不抵当前版
  const late = registerCheck(swap, { piece: 'left', version: 'v21', at: at(4) })
  assert.equal(late.outcome, 'stale')
  assert.equal(verifiedPieces(late.next).left, undefined)
})

test('验片中断后恢复，已验的那片保留', () => {
  let swap = initialSwap()
  swap = registerCheck(swap, { piece: 'right', version: 'v21', at: at(1) }).next

  const restored = restore(swap) // 中断 → 恢复
  assert.equal(verifiedPieces(restored).right?.piece, 'right')
  assert.equal(verifiedPieces(restored).left, undefined)

  const done = registerCheck(restored, { piece: 'left', version: 'v21', at: at(2) }).next
  assert.equal(canDeliver(done), true)
})

test('交货后不再接受登记与换版', () => {
  let swap = initialSwap()
  swap = registerCheck(swap, { piece: 'left', version: 'v21', at: at(1) }).next
  swap = registerCheck(swap, { piece: 'right', version: 'v21', at: at(2) }).next
  swap = deliver(swap, at(5)).next
  assert.ok(swap.deliveredAt)

  assert.equal(registerCheck(swap, { piece: 'left', version: 'v21', at: at(6) }).outcome, 'duplicate')
  assert.equal(switchVersion(swap, 'v20').epoch, swap.epoch)
  assert.match(deliver(swap, at(7)).error, /已交货/)
})
