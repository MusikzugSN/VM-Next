export function withError(errors: ReadonlySet<string>, path: string, failed: boolean): ReadonlySet<string> {
  if (failed === errors.has(path)) return errors;
  const next = new Set(errors);
  if (failed) next.add(path);
  else next.delete(path);
  return next;
}
