import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { deliver, initialSwap, registerCheck, switchVersion } from '../domain/swap'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { Item, Parameters, PatternVersion, PieceSide, Role, Snapshot, State } from './types'

function normalize(state: State | undefined): State | undefined {
  if (!state) return state
  const swap = state.swap
  const valid = swap && (swap.version === 'v20' || swap.version === 'v21')
    && typeof swap.epoch === 'number' && Array.isArray(swap.checks) && typeof swap.deliveredAt === 'string'
  return { ...state, swap: valid ? swap : initialSwap() }
}

export function createWorkspace() {
  let current: State = normalize(readState()) ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator', swap: initialSwap() }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    swapCheck(piece: PieceSide, version?: PatternVersion) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      if (current.swap.deliveredAt) return '本件已交货，不再登记验片。'
      const at = new Date().toISOString()
      const { next, outcome } = registerCheck(current.swap, { piece, version: version ?? current.swap.version, at })
      if (outcome === 'duplicate') return '这片本代已登记过，重试不重复算件。'
      if (outcome === 'stale') return '旧版验片记录晚到，已留档但不抵新版。'
      return commit({ ...current, swap: next })
    },
    swapSwitch(version: PatternVersion) {
      if (current.role !== 'reviewer') return '请切换到复核员后换版。'
      if (current.swap.deliveredAt) return '本件已交货，不再换版。'
      if (version === current.swap.version) return '当前已是这一版。'
      return commit({ ...current, swap: switchVersion(current.swap, version) })
    },
    swapDeliver() {
      if (current.role !== 'reviewer') return '请切换到复核员后交货。'
      const { next, error } = deliver(current.swap, new Date().toISOString())
      if (error) return error
      return commit({ ...current, swap: next })
    },
  }
}

export const workspace = createWorkspace()
