import { useSyncExternalStore } from 'react'

/** Tiny global store: createStore(initial) -> { get, set, use(selector) } */
export function createStore<T extends object>(initial: T) {
  let state = initial
  const subs = new Set<() => void>()
  const get = () => state
  const set = (patch: Partial<T> | ((s: T) => Partial<T>)) => {
    const p = typeof patch === 'function' ? patch(state) : patch
    state = { ...state, ...p }
    subs.forEach((f) => f())
  }
  const subscribe = (f: () => void) => {
    subs.add(f)
    return () => subs.delete(f)
  }
  function use(): T
  function use<R>(sel: (s: T) => R): R
  function use<R>(sel?: (s: T) => R) {
    return useSyncExternalStore(subscribe, () => (sel ? sel(state) : state))
  }
  return { get, set, subscribe, use }
}

/** localStorage-backed JSON value */
export function saved<T>(key: string, fallback: T) {
  return {
    get(): T {
      try {
        const v = localStorage.getItem('zeet:' + key)
        return v == null ? fallback : { ...fallback, ...JSON.parse(v) }
      } catch {
        return fallback
      }
    },
    set(v: T) {
      localStorage.setItem('zeet:' + key, JSON.stringify(v))
    }
  }
}
