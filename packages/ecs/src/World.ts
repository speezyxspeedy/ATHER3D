export type Entity = number;
export type ComponentType<Component extends object = object> = Function & { readonly prototype: Component };

export class World {
  private nextEntity = 1;
  private readonly entities = new Set<Entity>();
  private readonly stores = new Map<Function, Map<Entity, object>>();

  createEntity(): Entity {
    if (!Number.isSafeInteger(this.nextEntity)) throw new RangeError('Entity id space has been exhausted.');
    const entity = this.nextEntity++;
    this.entities.add(entity);
    return entity;
  }

  hasEntity(entity: Entity): boolean { return this.entities.has(entity); }

  destroyEntity(entity: Entity): boolean {
    if (!this.entities.delete(entity)) return false;
    for (const [type, store] of this.stores) {
      store.delete(entity);
      if (store.size === 0) this.stores.delete(type);
    }
    return true;
  }

  setComponent<Component extends object>(
    entity: Entity,
    type: ComponentType<Component>,
    component: Component,
  ): this {
    this.assertEntity(entity);
    if (!(component instanceof type)) {
      throw new TypeError('Component value must be an instance of its registered component type.');
    }
    let store = this.stores.get(type);
    if (!store) {
      store = new Map<Entity, object>();
      this.stores.set(type, store);
    }
    store.set(entity, component);
    return this;
  }

  getComponent<Component extends object>(
    entity: Entity,
    type: ComponentType<Component>,
  ): Component | undefined {
    if (!this.entities.has(entity)) return undefined;
    return this.stores.get(type)?.get(entity) as Component | undefined;
  }

  hasComponent(entity: Entity, type: ComponentType): boolean {
    return this.stores.get(type)?.has(entity) ?? false;
  }

  removeComponent(entity: Entity, type: ComponentType): boolean {
    const removed = this.stores.get(type)?.delete(entity) ?? false;
    if (this.stores.get(type)?.size === 0) this.stores.delete(type);
    return removed;
  }

  query(...types: ComponentType[]): Entity[] {
    if (types.length === 0) return [...this.entities];
    let smallest: Map<Entity, object> | undefined;
    for (const type of types) {
      const store = this.stores.get(type);
      if (!store) return [];
      if (!smallest || store.size < smallest.size) smallest = store;
    }
    if (!smallest) return [];
    const result: Entity[] = [];
    for (const entity of smallest.keys()) {
      if (this.entities.has(entity) && types.every((type) => this.stores.get(type)?.has(entity))) {
        result.push(entity);
      }
    }
    return result;
  }

  clear(): void {
    this.entities.clear();
    this.stores.clear();
  }

  private assertEntity(entity: Entity): void {
    if (!this.entities.has(entity)) throw new RangeError(`Entity ${entity} does not exist in this world.`);
  }
}
