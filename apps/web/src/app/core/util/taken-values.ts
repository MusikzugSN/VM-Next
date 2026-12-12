export function takenByOthers<T, V>(
  entries: readonly T[],
  self: T,
  valueOf: (entry: T) => V | null,
  competes: (other: T) => boolean = () => true,
): ReadonlySet<V> {
  const others = entries.filter((entry) => entry !== self && competes(entry));
  return new Set(others.map(valueOf).filter((value) => value !== null));
}
