export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

export type PieceSide = 'left' | 'right'
export type PatternVersion = 'v20' | 'v21'
export type CheckRecord = {
  key: string // 幂等键：同一次登记重试复用同一键，重复提交不重复算件
  piece: PieceSide
  version: PatternVersion // 这片按哪一版验的
  epoch: number // 登记时的版本代次
  at: string
  stale: boolean // 换版后晚到的旧版记录：留档但不抵当前版本
}
export type SwapState = {
  version: PatternVersion // 师傅选定的当前定型版本
  epoch: number // 版本代次，每换一次版 +1
  checks: CheckRecord[]
  deliveredAt: string // 空串 = 未交货
}
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role; swap: SwapState }
