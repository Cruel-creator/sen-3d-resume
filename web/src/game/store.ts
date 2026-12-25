import { create } from 'zustand'
import { STOPS } from './data'

export type Phase = 'intro' | 'racing' | 'finished'

interface GameState {
  phase: Phase
  visited: string[]
  activeStop: string | null
  /** The open card was reopened from the progress list, so it stays until closed. */
  pinned: boolean
  lapStart: number | null
  lapTime: number | null
  toast: string | null
  radioOpen: boolean
  speedKmh: number
  carX: number
  carZ: number
  resetToken: number
  start: () => void
  visit: (id: string) => void
  closeStop: () => void
  reopen: (id: string) => void
  crossLine: (elapsedMs?: number) => void
  setToast: (t: string | null) => void
  setRadio: (open: boolean) => void
  setTelemetry: (speedKmh: number, x: number, z: number) => void
  raceAgain: () => void
}

export const useGame = create<GameState>((set, get) => ({
  phase: 'intro',
  visited: [],
  activeStop: null,
  pinned: false,
  lapStart: null,
  lapTime: null,
  toast: null,
  radioOpen: false,
  speedKmh: 0,
  carX: 0,
  carZ: 0,
  resetToken: 0,
  start: () => set({ phase: 'racing', lapStart: performance.now(), visited: [], lapTime: null }),
  visit: (id) => {
    const { visited } = get()
    set({ activeStop: id, pinned: false, visited: visited.includes(id) ? visited : [...visited, id] })
  },
  closeStop: () => set({ activeStop: null, pinned: false }),
  reopen: (id) => set((s) => ({ activeStop: s.activeStop === id ? null : id, pinned: true })),
  crossLine: (elapsedMs) => {
    const { visited, lapStart, phase } = get()
    if (phase !== 'racing') return
    if (visited.length === STOPS.length) {
      set({
        phase: 'finished',
        activeStop: null,
        lapTime: elapsedMs !== undefined ? elapsedMs / 1000 : lapStart ? (performance.now() - lapStart) / 1000 : null,
      })
    } else if (visited.length > 0) {
      const missed = STOPS.filter((s) => !visited.includes(s.id)).map((s) => s.corner)
      set({ toast: `Missed ${missed.join(', ')}. Keep going for the podium!` })
    }
  },
  setToast: (toast) => set({ toast }),
  setRadio: (radioOpen) => set({ radioOpen }),
  setTelemetry: (speedKmh, carX, carZ) => set({ speedKmh, carX, carZ }),
  raceAgain: () =>
    set((s) => ({
      phase: 'racing',
      visited: [],
      activeStop: null,
      lapTime: null,
      lapStart: performance.now(),
      toast: null,
      resetToken: s.resetToken + 1,
    })),
}))
