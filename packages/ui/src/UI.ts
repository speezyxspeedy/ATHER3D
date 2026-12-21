import { EventEmitter } from '@aether3d/core';

export type UIAnchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface UIRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface UIElementOptions {
  id?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  anchor?: UIAnchor;
  visible?: boolean;
  interactive?: boolean;
}

export class UIElement {
  readonly id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  anchor: UIAnchor;
  visible: boolean;
  interactive: boolean;
  hovered = false;
  pressed = false;
  readonly computedRect: UIRect = { x: 0, y: 0, width: 0, height: 0 };
  parent: UIElement | null = null;
  protected readonly childElements: UIElement[] = [];
  protected disposed = false;

  constructor(options: UIElementOptions = {}) {
    this.id = options.id ?? '';
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.width = options.width ?? 100;
    this.height = options.height ?? 32;
    this.anchor = options.anchor ?? 'top-left';
    this.visible = options.visible ?? true;
    this.interactive = options.interactive ?? false;
  }

  get children(): readonly UIElement[] {
    return this.childElements;
  }

  add(...elements: UIElement[]): this {
    if (this.disposed) throw new Error('Cannot add children to a disposed UIElement.');
    for (const el of elements) {
      if (el === this) throw new Error('UIElement cannot parent itself.');
      el.parent?.remove(el);
      el.parent = this;
      this.childElements.push(el);
    }
    return this;
  }

  remove(element: UIElement): this {
    const idx = this.childElements.indexOf(element);
    if (idx !== -1) {
      this.childElements.splice(idx, 1);
      element.parent = null;
    }
    return this;
  }

  computeLayout(parentRect: UIRect): void {
    const [ax, ay] = anchorOffset(this.anchor, parentRect.width, parentRect.height, this.width, this.height);
    this.computedRect.x = parentRect.x + ax + this.x;
    this.computedRect.y = parentRect.y + ay + this.y;
    this.computedRect.width = this.width;
    this.computedRect.height = this.height;
    for (const child of this.childElements) {
      if (child.visible) child.computeLayout(this.computedRect);
    }
  }

  containsPoint(px: number, py: number): boolean {
    const r = this.computedRect;
    return px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const child of [...this.childElements]) child.dispose();
    this.childElements.length = 0;
    this.parent = null;
  }
}

export class UILabel extends UIElement {
  text: string;

  constructor(text: string, options: UIElementOptions = {}) {
    super(options);
    this.text = text;
  }
}

interface ButtonEvents {
  click: [button: UIButton];
}

export class UIButton extends UIElement {
  readonly events = new EventEmitter<ButtonEvents>();
  label: string;

  constructor(label: string, options: UIElementOptions = {}) {
    super({ ...options, interactive: true });
    this.label = label;
  }
}

export class UIProgressBar extends UIElement {
  private valueInternal = 0;

  constructor(value = 0, options: UIElementOptions = {}) {
    super(options);
    this.value = value;
  }

  get value(): number {
    return this.valueInternal;
  }

  set value(next: number) {
    if (!Number.isFinite(next)) throw new RangeError('UIProgressBar value must be finite.');
    this.valueInternal = Math.max(0, Math.min(1, next));
  }
}

export class UIRoot extends UIElement {
  private lastHovered: UIElement | null = null;
  private lastPressed: UIElement | null = null;

  constructor(width = 960, height = 540) {
    super({ width, height, anchor: 'top-left' });
    this.computeLayout({ x: 0, y: 0, width, height });
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) throw new RangeError('UIRoot dimensions must be positive.');
    this.width = width;
    this.height = height;
    this.computeLayout({ x: 0, y: 0, width, height });
  }

  hitTest(px: number, py: number): UIElement | null {
    const walk = (node: UIElement): UIElement | null => {
      if (!node.visible) return null;
      for (let i = node.children.length - 1; i >= 0; i--) {
        const hit = walk(node.children[i]!);
        if (hit) return hit;
      }
      if (node !== this && node.interactive && node.containsPoint(px, py)) return node;
      return null;
    };
    return walk(this);
  }

  handlePointerMove(px: number, py: number): UIElement | null {
    const hit = this.hitTest(px, py);
    if (this.lastHovered && this.lastHovered !== hit) {
      this.lastHovered.hovered = false;
    }
    if (hit) hit.hovered = true;
    this.lastHovered = hit;
    return hit;
  }

  handlePointerDown(px: number, py: number): UIElement | null {
    const hit = this.hitTest(px, py);
    if (this.lastPressed && this.lastPressed !== hit) {
      this.lastPressed.pressed = false;
    }
    if (hit) hit.pressed = true;
    this.lastPressed = hit;
    return hit;
  }

  handlePointerUp(px: number, py: number): UIElement | null {
    const hit = this.hitTest(px, py);
    const prevPressed = this.lastPressed;
    if (prevPressed) {
      prevPressed.pressed = false;
      this.lastPressed = null;
      if (prevPressed === hit && prevPressed instanceof UIButton) {
        prevPressed.events.emit('click', prevPressed);
      }
    }
    return hit;
  }
}

function anchorOffset(
  anchor: UIAnchor,
  pw: number,
  ph: number,
  w: number,
  h: number,
): [number, number] {
  switch (anchor) {
    case 'top-left':
      return [0, 0];
    case 'top-center':
      return [(pw - w) * 0.5, 0];
    case 'top-right':
      return [pw - w, 0];
    case 'center':
      return [(pw - w) * 0.5, (ph - h) * 0.5];
    case 'bottom-left':
      return [0, ph - h];
    case 'bottom-center':
      return [(pw - w) * 0.5, ph - h];
    case 'bottom-right':
      return [pw - w, ph - h];
  }
}
