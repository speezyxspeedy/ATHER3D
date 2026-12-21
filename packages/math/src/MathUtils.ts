export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

export function inverseLerp(start: number, end: number, value: number): number {
  return start === end ? 0 : (value - start) / (end - start);
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp(inverseLerp(edge0, edge1, value), 0, 1);
  return t * t * (3 - 2 * t);
}

export function damp(current: number, target: number, smoothing: number, deltaTime: number): number {
  if (smoothing < 0 || deltaTime < 0) throw new RangeError('Smoothing and delta time must be non-negative.');
  return lerp(current, target, 1 - Math.exp(-smoothing * deltaTime));
}
