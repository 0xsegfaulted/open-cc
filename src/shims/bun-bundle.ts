// Shim for bun:bundle - feature() always returns false in dev mode
export function feature(_name: string): boolean {
  return false;
}
