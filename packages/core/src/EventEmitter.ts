export type EventListener<Arguments extends unknown[]> = (...arguments_: Arguments) => void;

export class EventEmitter<Events extends { [Key in keyof Events]: unknown[] }> {
  private readonly listeners = new Map<keyof Events, Set<EventListener<unknown[]>>>();

  on<Key extends keyof Events>(event: Key, listener: EventListener<Events[Key]>): () => void {
    let listeners = this.listeners.get(event);
    if (!listeners) {
      listeners = new Set<EventListener<unknown[]>>();
      this.listeners.set(event, listeners);
    }
    listeners.add(listener as EventListener<unknown[]>);
    return () => this.off(event, listener);
  }

  once<Key extends keyof Events>(event: Key, listener: EventListener<Events[Key]>): () => void {
    const unsubscribe = this.on(event, (...arguments_: Events[Key]) => {
      unsubscribe();
      listener(...arguments_);
    });
    return unsubscribe;
  }

  off<Key extends keyof Events>(event: Key, listener: EventListener<Events[Key]>): void {
    const listeners = this.listeners.get(event);
    listeners?.delete(listener as EventListener<unknown[]>);
    if (listeners?.size === 0) this.listeners.delete(event);
  }

  emit<Key extends keyof Events>(event: Key, ...arguments_: Events[Key]): void {
    const listeners = this.listeners.get(event);
    if (!listeners) return;
    for (const listener of [...listeners]) listener(...arguments_);
  }

  removeAllListeners(event?: keyof Events): void {
    if (event === undefined) this.listeners.clear();
    else this.listeners.delete(event);
  }
}
