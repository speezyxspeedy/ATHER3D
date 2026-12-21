export interface UIThemeSpec {
  readonly id: string;
  readonly fontFamily: string;
  readonly backgroundHex: string;
  readonly foregroundHex: string;
  readonly accentHex: string;
  readonly focusRingHex: string;
  readonly baseScale: number;
}

export const DEFAULT_UI_THEMES: Record<'tactical_dark' | 'anime_pastel' | 'high_contrast', UIThemeSpec> = {
  tactical_dark: {
    id: 'tactical_dark',
    fontFamily: 'system-ui, sans-serif',
    backgroundHex: '#101622',
    foregroundHex: '#e6eefc',
    accentHex: '#4f9dff',
    focusRingHex: '#ffd166',
    baseScale: 1.0,
  },
  anime_pastel: {
    id: 'anime_pastel',
    fontFamily: 'system-ui, sans-serif',
    backgroundHex: '#1f2342',
    foregroundHex: '#fff5fa',
    accentHex: '#ff7eb6',
    focusRingHex: '#7ef2ff',
    baseScale: 1.0,
  },
  high_contrast: {
    id: 'high_contrast',
    fontFamily: 'system-ui, sans-serif',
    backgroundHex: '#000000',
    foregroundHex: '#ffffff',
    accentHex: '#ffe600',
    focusRingHex: '#00ff99',
    baseScale: 1.15,
  },
};

export interface ProjectedWorldAnchor {
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
  readonly ndcZ: number;
}

/**
 * Projects a 3D world point onto 2D viewport pixel coordinates using a column-major 4x4 ViewProjection matrix.
 */
export function projectWorldPointToScreen(
  worldX: number,
  worldY: number,
  worldZ: number,
  viewProjectionElements: ArrayLike<number>,
  viewportWidth: number,
  viewportHeight: number,
): ProjectedWorldAnchor {
  const m = viewProjectionElements;
  const cx = (m[0] ?? 1) * worldX + (m[4] ?? 0) * worldY + (m[8] ?? 0) * worldZ + (m[12] ?? 0);
  const cy = (m[1] ?? 0) * worldX + (m[5] ?? 1) * worldY + (m[9] ?? 0) * worldZ + (m[13] ?? 0);
  const cz = (m[2] ?? 0) * worldX + (m[6] ?? 0) * worldY + (m[10] ?? 1) * worldZ + (m[14] ?? 0);
  const cw = (m[3] ?? 0) * worldX + (m[7] ?? 0) * worldY + (m[11] ?? 0) * worldZ + (m[15] ?? 1);

  if (cw <= 1e-5) {
    return { screenX: -9999, screenY: -9999, visible: false, ndcZ: 2 };
  }
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  const visible = ndcX >= -1 && ndcX <= 1 && ndcY >= -1 && ndcY <= 1 && ndcZ >= -1 && ndcZ <= 1;
  return {
    screenX: (ndcX * 0.5 + 0.5) * viewportWidth,
    screenY: (-ndcY * 0.5 + 0.5) * viewportHeight,
    visible,
    ndcZ,
  };
}

export interface RichTextSpan {
  readonly text: string;
  readonly color?: string;
  readonly bold?: boolean;
}

/**
 * Parses inline UI markup tokens like `[color=#ff9933][b]CRITICAL[/b][/color] hit` into safe typed spans.
 */
export function parseRichTextSpans(markup: string): RichTextSpan[] {
  const spans: RichTextSpan[] = [];
  const regex = /\[color=(#[0-9a-fA-F]{3,8})\](.*?)\[\/color\]|\[b\](.*?)\[\/b\]/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markup)) !== null) {
    if (match.index > lastIdx) {
      spans.push({ text: markup.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined && match[2] !== undefined) {
      spans.push({ text: match[2], color: match[1] });
    } else if (match[3] !== undefined) {
      spans.push({ text: match[3], bold: true });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < markup.length) {
    spans.push({ text: markup.slice(lastIdx) });
  }
  return spans;
}

/**
 * Observable reactive data binding store decoupling game/editor UI widgets from simulation state.
 */
export class UIDataBindingStore {
  private readonly values = new Map<string, unknown>();
  private readonly watchers = new Map<string, Set<(value: unknown) => void>>();

  set<T>(key: string, value: T): void {
    this.values.set(key, value);
    for (const cb of this.watchers.get(key) ?? []) cb(value);
  }

  get<T>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }

  subscribe<T>(key: string, cb: (value: T) => void): () => void {
    let set = this.watchers.get(key);
    if (!set) {
      set = new Set();
      this.watchers.set(key, set);
    }
    const wrapped = (val: unknown) => cb(val as T);
    set.add(wrapped);
    return () => set!.delete(wrapped);
  }
}

export class LocalizationTable {
  private locale = 'en';
  private readonly dictionaries = new Map<string, Map<string, string>>();

  addTranslations(locale: string, entries: Record<string, string>): this {
    let map = this.dictionaries.get(locale);
    if (!map) {
      map = new Map();
      this.dictionaries.set(locale, map);
    }
    for (const [k, v] of Object.entries(entries)) map.set(k, v);
    return this;
  }

  setLocale(locale: string): void {
    this.locale = locale;
  }

  t(key: string, fallback?: string): string {
    return this.dictionaries.get(this.locale)?.get(key) ?? this.dictionaries.get('en')?.get(key) ?? fallback ?? key;
  }
}

export class FocusNavigationRing {
  private focusedIndex = 0;

  constructor(private readonly itemIds: string[] = []) {}

  get currentId(): string | null {
    return this.itemIds.length > 0 ? (this.itemIds[this.focusedIndex] ?? null) : null;
  }

  moveNext(): string | null {
    if (this.itemIds.length === 0) return null;
    this.focusedIndex = (this.focusedIndex + 1) % this.itemIds.length;
    return this.currentId;
  }

  movePrevious(): string | null {
    if (this.itemIds.length === 0) return null;
    this.focusedIndex = (this.focusedIndex - 1 + this.itemIds.length) % this.itemIds.length;
    return this.currentId;
  }
}
