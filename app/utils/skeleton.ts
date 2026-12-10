// Placeholder rows for <Skeleton> / <AsyncState placeholder> (t3729): the real component renders these while pending,
// so the skeleton has the real shape. Give the sample realistic lengths (a typical name, a 2-line description) and
// the optional parts the real rows usually have. Ids are unique so v-for keys stay stable.
export function skeletonItems<T extends object>(sample: T | ((i: number) => T), n = 3): (Omit<T, 'id'> & { id: string })[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => ({ ...(typeof sample === 'function' ? (sample as (i: number) => T)(i) : sample), id: `skeleton-${i}` }))
}
