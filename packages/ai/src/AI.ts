export type BehaviorStatus = 'success' | 'failure' | 'running';

export interface BehaviorNode<TContext> {
  tick(context: TContext, deltaTime: number): BehaviorStatus;
  reset?(): void;
}

export class ConditionNode<TContext> implements BehaviorNode<TContext> {
  constructor(private readonly predicate: (context: TContext) => boolean) {}

  tick(context: TContext): BehaviorStatus {
    return this.predicate(context) ? 'success' : 'failure';
  }
}

export class ActionNode<TContext> implements BehaviorNode<TContext> {
  constructor(private readonly action: (context: TContext, deltaTime: number) => BehaviorStatus) {}

  tick(context: TContext, deltaTime: number): BehaviorStatus {
    return this.action(context, deltaTime);
  }
}

export class Inverter<TContext> implements BehaviorNode<TContext> {
  constructor(private readonly child: BehaviorNode<TContext>) {}

  tick(context: TContext, deltaTime: number): BehaviorStatus {
    const status = this.child.tick(context, deltaTime);
    if (status === 'success') return 'failure';
    if (status === 'failure') return 'success';
    return 'running';
  }

  reset(): void {
    this.child.reset?.();
  }
}

export class Sequence<TContext> implements BehaviorNode<TContext> {
  private currentIndex = 0;

  constructor(private readonly children: readonly BehaviorNode<TContext>[]) {}

  tick(context: TContext, deltaTime: number): BehaviorStatus {
    while (this.currentIndex < this.children.length) {
      const status = this.children[this.currentIndex]!.tick(context, deltaTime);
      if (status === 'running') return 'running';
      if (status === 'failure') {
        this.currentIndex = 0;
        return 'failure';
      }
      this.currentIndex++;
    }
    this.currentIndex = 0;
    return 'success';
  }

  reset(): void {
    this.currentIndex = 0;
    for (const child of this.children) child.reset?.();
  }
}

export class Selector<TContext> implements BehaviorNode<TContext> {
  private currentIndex = 0;

  constructor(private readonly children: readonly BehaviorNode<TContext>[]) {}

  tick(context: TContext, deltaTime: number): BehaviorStatus {
    while (this.currentIndex < this.children.length) {
      const status = this.children[this.currentIndex]!.tick(context, deltaTime);
      if (status === 'running') return 'running';
      if (status === 'success') {
        this.currentIndex = 0;
        return 'success';
      }
      this.currentIndex++;
    }
    this.currentIndex = 0;
    return 'failure';
  }

  reset(): void {
    this.currentIndex = 0;
    for (const child of this.children) child.reset?.();
  }
}

export class BehaviorTree<TContext> {
  constructor(private readonly root: BehaviorNode<TContext>) {}

  tick(context: TContext, deltaTime = 0): BehaviorStatus {
    return this.root.tick(context, deltaTime);
  }

  reset(): void {
    this.root.reset?.();
  }
}

export interface StateDefinition<TContext> {
  onEnter?(context: TContext): void;
  onUpdate?(context: TContext, deltaTime: number): void;
  onExit?(context: TContext): void;
}

export class StateMachine<TContext, TState extends string = string> {
  private readonly states = new Map<TState, StateDefinition<TContext>>();
  private activeState: TState | null = null;

  addState(name: TState, definition: StateDefinition<TContext>): this {
    this.states.set(name, definition);
    return this;
  }

  get currentState(): TState | null {
    return this.activeState;
  }

  transitionTo(nextState: TState, context: TContext): void {
    const nextDef = this.states.get(nextState);
    if (!nextDef) throw new Error(`Unknown state "${nextState}".`);
    if (this.activeState !== null) {
      this.states.get(this.activeState)?.onExit?.(context);
    }
    this.activeState = nextState;
    nextDef.onEnter?.(context);
  }

  update(context: TContext, deltaTime: number): void {
    if (this.activeState === null) return;
    this.states.get(this.activeState)?.onUpdate?.(context, deltaTime);
  }
}

export interface UtilityOption<TContext, TAction = string> {
  readonly id: TAction;
  score(context: TContext): number;
}

export class UtilitySelector<TContext, TAction = string> {
  constructor(private readonly options: readonly UtilityOption<TContext, TAction>[]) {}

  select(context: TContext): { id: TAction; score: number } | null {
    let best: { id: TAction; score: number } | null = null;
    for (const option of this.options) {
      const score = option.score(context);
      if (!Number.isFinite(score)) continue;
      if (!best || score > best.score) {
        best = { id: option.id, score };
      }
    }
    return best;
  }
}
