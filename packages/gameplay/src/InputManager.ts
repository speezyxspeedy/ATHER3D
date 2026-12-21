interface KeyboardEventLike extends Event {
  code?: unknown;
  repeat?: unknown;
}

interface MouseEventLike extends Event {
  button?: unknown;
  movementX?: unknown;
  movementY?: unknown;
}

interface WheelEventLike extends Event {
  deltaY?: unknown;
}

export interface InputManagerOptions {
  gamepadProvider?: () => readonly (Gamepad | null)[];
}

export interface GamepadAxisBindingOptions {
  deadzone?: number;
  pressThreshold?: number;
  scale?: number;
}

interface GamepadButtonBinding {
  readonly source: string;
  readonly gamepadIndex: number;
  readonly buttonIndex: number;
  readonly threshold: number;
}

interface GamepadAxisBinding {
  readonly source: string;
  readonly action: string;
  readonly gamepadIndex: number;
  readonly axisIndex: number;
  readonly deadzone: number;
  readonly pressThreshold: number;
  readonly scale: number;
}

export class InputManager {
  private readonly actionsBySource = new Map<string, Set<string>>();
  private readonly sourcesByAction = new Map<string, Set<string>>();
  private readonly activeSources = new Set<string>();
  private readonly sourceValues = new Map<string, number>();
  private readonly pressedActions = new Set<string>();
  private readonly pressedThisFrame = new Set<string>();
  private readonly releasedThisFrame = new Set<string>();
  private readonly gamepadButtonBindings: GamepadButtonBinding[] = [];
  private readonly gamepadAxisBindings: GamepadAxisBinding[] = [];
  private readonly gamepadProvider: () => readonly (Gamepad | null)[];
  private pointerDeltaX = 0;
  private pointerDeltaY = 0;
  private wheelDelta = 0;
  private nextAxisBindingId = 0;
  private focused = true;
  private disposed = false;

  private readonly onKeyDown = (event: Event): void => {
    const keyEvent = event as KeyboardEventLike;
    if (typeof keyEvent.code === 'string' && keyEvent.repeat !== true) {
      this.setDigitalSource(`key:${keyEvent.code}`, true);
    }
  };

  private readonly onKeyUp = (event: Event): void => {
    const keyEvent = event as KeyboardEventLike;
    if (typeof keyEvent.code === 'string') this.setDigitalSource(`key:${keyEvent.code}`, false);
  };

  private readonly onMouseDown = (event: Event): void => {
    const mouseEvent = event as MouseEventLike;
    if (!Number.isInteger(mouseEvent.button) || (mouseEvent.button as number) < 0) return;
    const button = mouseEvent.button as number;
    this.setDigitalSource(`mouse:${button}`, true);
  };

  private readonly onMouseUp = (event: Event): void => {
    const mouseEvent = event as MouseEventLike;
    if (!Number.isInteger(mouseEvent.button) || (mouseEvent.button as number) < 0) return;
    const button = mouseEvent.button as number;
    this.setDigitalSource(`mouse:${button}`, false);
  };

  private readonly onMouseMove = (event: Event): void => {
    const mouseEvent = event as MouseEventLike;
    if (Number.isFinite(mouseEvent.movementX)) this.pointerDeltaX += mouseEvent.movementX as number;
    if (Number.isFinite(mouseEvent.movementY)) this.pointerDeltaY += mouseEvent.movementY as number;
  };

  private readonly onWheel = (event: Event): void => {
    const wheelEvent = event as WheelEventLike;
    if (Number.isFinite(wheelEvent.deltaY)) this.wheelDelta += wheelEvent.deltaY as number;
  };

  private readonly onBlur = (): void => {
    this.focused = false;
    for (const action of this.pressedActions) this.releasedThisFrame.add(action);
    this.pressedActions.clear();
    this.activeSources.clear();
    for (const source of this.sourceValues.keys()) this.sourceValues.set(source, 0);
    this.pointerDeltaX = 0;
    this.pointerDeltaY = 0;
    this.wheelDelta = 0;
  };

  private readonly onFocus = (): void => {
    this.focused = true;
  };

  constructor(
    private readonly target: EventTarget,
    options: InputManagerOptions = {},
  ) {
    this.gamepadProvider = options.gamepadProvider ?? getConnectedGamepads;
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('mousedown', this.onMouseDown);
    target.addEventListener('mouseup', this.onMouseUp);
    target.addEventListener('mousemove', this.onMouseMove);
    target.addEventListener('wheel', this.onWheel);
    target.addEventListener('blur', this.onBlur);
    target.addEventListener('focus', this.onFocus);
  }

  bindKey(action: string, code: string): this {
    this.assertActive();
    if (!action.trim() || !code.trim()) throw new TypeError('Input action and key code must be non-empty.');
    this.bindSource(action, `key:${code}`);
    return this;
  }

  bindMouseButton(action: string, button: number): this {
    this.assertActive();
    validateAction(action);
    validateIndex(button, 'Mouse button');
    this.bindSource(action, `mouse:${button}`);
    return this;
  }

  bindGamepadButton(action: string, gamepadIndex: number, buttonIndex: number, threshold = 0.5): this {
    this.assertActive();
    validateAction(action);
    validateIndex(gamepadIndex, 'Gamepad index');
    validateIndex(buttonIndex, 'Gamepad button index');
    if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1) {
      throw new RangeError('Gamepad button threshold must be greater than zero and at most one.');
    }
    const source = `gamepad-button:${gamepadIndex}:${buttonIndex}`;
    const existing = this.gamepadButtonBindings.find((binding) => binding.source === source);
    if (existing && existing.threshold !== threshold) {
      throw new RangeError('Bindings for the same gamepad button must use the same threshold.');
    }
    this.bindSource(action, source);
    if (!existing) {
      this.gamepadButtonBindings.push({ source, gamepadIndex, buttonIndex, threshold });
    }
    return this;
  }

  bindGamepadAxis(
    action: string,
    gamepadIndex: number,
    axisIndex: number,
    options: GamepadAxisBindingOptions = {},
  ): this {
    this.assertActive();
    validateAction(action);
    validateIndex(gamepadIndex, 'Gamepad index');
    validateIndex(axisIndex, 'Gamepad axis index');
    const deadzone = options.deadzone ?? 0.15;
    const pressThreshold = options.pressThreshold ?? 0.5;
    const scale = options.scale ?? 1;
    if (!Number.isFinite(deadzone) || deadzone < 0 || deadzone >= 1 ||
        !Number.isFinite(pressThreshold) || pressThreshold <= 0 || pressThreshold > 1 ||
        !Number.isFinite(scale) || scale === 0 || Math.abs(scale) > 1 ||
        pressThreshold > Math.abs(scale)) {
      throw new RangeError('Gamepad axis deadzone, press threshold, or scale is invalid.');
    }
    const existing = this.gamepadAxisBindings.find((binding) =>
      binding.action === action &&
      binding.gamepadIndex === gamepadIndex &&
      binding.axisIndex === axisIndex,
    );
    if (existing) {
      if (existing.deadzone !== deadzone ||
          existing.pressThreshold !== pressThreshold ||
          existing.scale !== scale) {
        throw new RangeError('Duplicate gamepad axis bindings must use the same options.');
      }
      return this;
    }
    const source = `gamepad-axis:${this.nextAxisBindingId++}`;
    this.gamepadAxisBindings.push({
      source,
      action,
      gamepadIndex,
      axisIndex,
      deadzone,
      pressThreshold,
      scale,
    });
    this.bindSource(action, source);
    return this;
  }

  unbindAction(action: string): boolean {
    this.assertActive();
    const sources = this.sourcesByAction.get(action);
    if (!sources) return false;
    const removedAxisSources = new Set(
      this.gamepadAxisBindings.filter((binding) => binding.action === action).map((binding) => binding.source),
    );
    for (const source of sources) {
      const actions = this.actionsBySource.get(source)!;
      actions.delete(action);
      if (actions.size === 0) this.actionsBySource.delete(source);
      if (removedAxisSources.has(source)) {
        this.activeSources.delete(source);
        this.sourceValues.delete(source);
      }
    }
    this.sourcesByAction.delete(action);
    const remainingAxisBindings = this.gamepadAxisBindings.filter((binding) => binding.action !== action);
    this.gamepadAxisBindings.length = 0;
    for (const binding of remainingAxisBindings) this.gamepadAxisBindings.push(binding);
    const remainingButtonBindings = this.gamepadButtonBindings
      .filter((binding) => this.actionsBySource.has(binding.source));
    this.gamepadButtonBindings.length = 0;
    for (const binding of remainingButtonBindings) this.gamepadButtonBindings.push(binding);
    if (this.pressedActions.delete(action)) this.releasedThisFrame.add(action);
    this.pressedThisFrame.delete(action);
    return true;
  }

  isPressed(action: string): boolean { return this.pressedActions.has(action); }
  wasPressed(action: string): boolean { return this.pressedThisFrame.has(action); }
  wasReleased(action: string): boolean { return this.releasedThisFrame.has(action); }

  getValue(action: string): number {
    let value = 0;
    for (const source of this.sourcesByAction.get(action) ?? []) {
      const sourceValue = this.sourceValues.get(source) ?? 0;
      if (Math.abs(sourceValue) > Math.abs(value)) value = sourceValue;
    }
    return value;
  }

  getAxis(positiveAction: string, negativeAction: string): number {
    return Number(this.isPressed(positiveAction)) - Number(this.isPressed(negativeAction));
  }

  getPointerDelta(): Readonly<{ x: number; y: number }> {
    return { x: this.pointerDeltaX, y: this.pointerDeltaY };
  }

  getWheelDelta(): number { return this.wheelDelta; }

  update(): void {
    this.assertActive();
    const gamepads = this.focused ? this.gamepadProvider() : [];
    for (const binding of this.gamepadButtonBindings) {
      const gamepad = gamepads[binding.gamepadIndex];
      const button = gamepad?.connected === false ? undefined : gamepad?.buttons[binding.buttonIndex];
      this.setDigitalSource(binding.source, Boolean(button?.pressed) ||
        (Number.isFinite(button?.value) && (button?.value ?? 0) >= binding.threshold));
    }
    for (const binding of this.gamepadAxisBindings) {
      const gamepad = gamepads[binding.gamepadIndex];
      const rawValue = gamepad?.connected === false ? 0 : gamepad?.axes[binding.axisIndex] ?? 0;
      const boundedValue = Number.isFinite(rawValue) ? Math.max(-1, Math.min(1, rawValue)) : 0;
      const magnitude = Math.abs(boundedValue);
      const normalizedValue = magnitude <= binding.deadzone
        ? 0
        : Math.sign(boundedValue) * Math.min(1, (magnitude - binding.deadzone) / (1 - binding.deadzone));
      const value = normalizedValue * binding.scale;
      this.sourceValues.set(binding.source, value);
      if (Math.abs(value) + 1e-12 >= binding.pressThreshold) this.activateSource(binding.source);
      else this.deactivateSource(binding.source);
    }
  }

  endFrame(): void {
    this.assertActive();
    this.pressedThisFrame.clear();
    this.releasedThisFrame.clear();
    this.pointerDeltaX = 0;
    this.pointerDeltaY = 0;
    this.wheelDelta = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('mousedown', this.onMouseDown);
    this.target.removeEventListener('mouseup', this.onMouseUp);
    this.target.removeEventListener('mousemove', this.onMouseMove);
    this.target.removeEventListener('wheel', this.onWheel);
    this.target.removeEventListener('blur', this.onBlur);
    this.target.removeEventListener('focus', this.onFocus);
    this.actionsBySource.clear();
    this.sourcesByAction.clear();
    this.activeSources.clear();
    this.sourceValues.clear();
    this.pressedActions.clear();
    this.pressedThisFrame.clear();
    this.releasedThisFrame.clear();
    this.gamepadButtonBindings.length = 0;
    this.gamepadAxisBindings.length = 0;
    this.disposed = true;
  }

  private bindSource(action: string, source: string): void {
    let actions = this.actionsBySource.get(source);
    if (!actions) {
      actions = new Set();
      this.actionsBySource.set(source, actions);
    }
    if (actions.has(action)) return;
    actions.add(action);
    let sources = this.sourcesByAction.get(action);
    if (!sources) {
      sources = new Set();
      this.sourcesByAction.set(action, sources);
    }
    sources.add(source);
    if (this.activeSources.has(source)) this.activateAction(action);
  }

  private setDigitalSource(source: string, active: boolean): void {
    this.sourceValues.set(source, active ? 1 : 0);
    if (active) this.activateSource(source);
    else this.deactivateSource(source);
  }

  private activateSource(source: string): void {
    if (this.activeSources.has(source)) return;
    this.activeSources.add(source);
    for (const action of this.actionsBySource.get(source) ?? []) this.activateAction(action);
  }

  private activateAction(action: string): void {
    if (this.pressedActions.has(action)) return;
    this.pressedActions.add(action);
    this.pressedThisFrame.add(action);
  }

  private deactivateSource(source: string): void {
    if (!this.activeSources.delete(source)) return;
    for (const action of this.actionsBySource.get(source) ?? []) {
      const hasOtherActiveSource = [...(this.sourcesByAction.get(action) ?? [])]
        .some((boundSource) => this.activeSources.has(boundSource));
      if (hasOtherActiveSource || !this.pressedActions.delete(action)) continue;
      this.releasedThisFrame.add(action);
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('This input manager has been disposed.');
  }
}

function getConnectedGamepads(): readonly (Gamepad | null)[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  return navigator.getGamepads();
}

function validateAction(action: string): void {
  if (!action.trim()) throw new TypeError('Input action must be non-empty.');
}

function validateIndex(index: number, label: string): void {
  if (!Number.isInteger(index) || index < 0) throw new RangeError(`${label} must be a non-negative integer.`);
}
