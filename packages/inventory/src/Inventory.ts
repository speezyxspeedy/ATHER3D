import { EventEmitter } from '@aether3d/core';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface ItemDefinition {
  readonly id: string;
  readonly name: string;
  readonly category?: string;
  readonly rarity?: ItemRarity;
  readonly maxStack?: number;
  readonly weight?: number;
  readonly equipSlot?: string;
  readonly maxDurability?: number;
}

export interface ItemStack {
  readonly itemId: string;
  quantity: number;
  durability?: number;
}

export interface InventoryOptions {
  capacity?: number;
  maxWeight?: number;
}

export interface SerializedInventory {
  capacity: number;
  maxWeight: number;
  slots: Array<ItemStack | null>;
  equipment: Record<string, ItemStack>;
}

export class ItemRegistry {
  private readonly items = new Map<string, ItemDefinition>();

  register(definition: ItemDefinition): this {
    if (!definition.id.trim()) throw new TypeError('Item id cannot be empty.');
    if (this.items.has(definition.id)) {
      throw new Error(`Item "${definition.id}" is already registered.`);
    }
    const maxStack = definition.maxStack ?? 99;
    const weight = definition.weight ?? 0;
    if (!Number.isInteger(maxStack) || maxStack < 1) throw new RangeError('Item maxStack must be >= 1.');
    if (!Number.isFinite(weight) || weight < 0) throw new RangeError('Item weight must be >= 0.');
    this.items.set(definition.id, { ...definition, maxStack, weight });
    return this;
  }

  get(itemId: string): ItemDefinition {
    const def = this.items.get(itemId);
    if (!def) throw new Error(`Unknown item "${itemId}".`);
    return def;
  }

  has(itemId: string): boolean {
    return this.items.has(itemId);
  }
}

interface InventoryEvents {
  changed: [];
}

export class Inventory {
  readonly events = new EventEmitter<InventoryEvents>();
  readonly capacity: number;
  readonly maxWeight: number;
  private readonly slots: Array<ItemStack | null>;
  private readonly equipment = new Map<string, ItemStack>();

  constructor(
    private readonly registry: ItemRegistry,
    options: InventoryOptions = {},
  ) {
    this.capacity = options.capacity ?? 24;
    this.maxWeight = options.maxWeight ?? Infinity;
    if (!Number.isInteger(this.capacity) || this.capacity < 1) {
      throw new RangeError('Inventory capacity must be a positive integer.');
    }
    if (this.maxWeight <= 0) throw new RangeError('Inventory maxWeight must be positive.');
    this.slots = new Array<ItemStack | null>(this.capacity).fill(null);
  }

  get totalWeight(): number {
    let weight = 0;
    for (const slot of this.slots) {
      if (slot) weight += (this.registry.get(slot.itemId).weight ?? 0) * slot.quantity;
    }
    for (const eq of this.equipment.values()) {
      weight += (this.registry.get(eq.itemId).weight ?? 0) * eq.quantity;
    }
    return weight;
  }

  getSlot(index: number): ItemStack | null {
    if (!Number.isInteger(index) || index < 0 || index >= this.capacity) {
      throw new RangeError(`Inventory slot ${index} is out of bounds.`);
    }
    const slot = this.slots[index];
    return slot ? { ...slot } : null;
  }

  getCount(itemId: string): number {
    let count = 0;
    for (const slot of this.slots) {
      if (slot?.itemId === itemId) count += slot.quantity;
    }
    return count;
  }

  addItem(itemId: string, quantity = 1): number {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new RangeError('Quantity to add must be a positive integer.');
    }
    const def = this.registry.get(itemId);
    const maxStack = def.maxStack ?? 99;
    const itemWeight = def.weight ?? 0;

    let remaining = quantity;
    if (itemWeight > 0 && Number.isFinite(this.maxWeight)) {
      const maxFitByWeight = Math.floor((this.maxWeight - this.totalWeight + 1e-9) / itemWeight);
      remaining = Math.min(remaining, Math.max(0, maxFitByWeight));
    }
    const acceptedTotal = remaining;
    if (acceptedTotal === 0) return 0;

    // Fill existing partial stacks first (for non-durability items)
    if (def.maxDurability === undefined) {
      for (const slot of this.slots) {
        if (!slot || slot.itemId !== itemId || slot.quantity >= maxStack) continue;
        const add = Math.min(remaining, maxStack - slot.quantity);
        slot.quantity += add;
        remaining -= add;
        if (remaining === 0) break;
      }
    }

    // Fill empty slots
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      if (this.slots[i] !== null) continue;
      const add = def.maxDurability !== undefined ? 1 : Math.min(remaining, maxStack);
      this.slots[i] = {
        itemId,
        quantity: add,
        ...(def.maxDurability !== undefined ? { durability: def.maxDurability } : {}),
      };
      remaining -= add;
    }

    const added = acceptedTotal - remaining;
    if (added > 0) this.events.emit('changed');
    return added;
  }

  removeItem(itemId: string, quantity = 1): number {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new RangeError('Quantity to remove must be a positive integer.');
    }
    let remaining = quantity;
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      const slot = this.slots[i];
      if (!slot || slot.itemId !== itemId) continue;
      const take = Math.min(remaining, slot.quantity);
      slot.quantity -= take;
      remaining -= take;
      if (slot.quantity === 0) this.slots[i] = null;
    }
    const removed = quantity - remaining;
    if (removed > 0) this.events.emit('changed');
    return removed;
  }

  equipFromSlot(slotIndex: number): void {
    const slot = this.slots[slotIndex];
    if (!slot) throw new Error(`Inventory slot ${slotIndex} is empty.`);
    const def = this.registry.get(slot.itemId);
    if (!def.equipSlot) throw new Error(`Item "${slot.itemId}" is not equippable.`);

    const previous = this.equipment.get(def.equipSlot) ?? null;
    this.equipment.set(def.equipSlot, slot);
    this.slots[slotIndex] = previous;
    this.events.emit('changed');
  }

  getEquipped(equipSlot: string): ItemStack | null {
    const item = this.equipment.get(equipSlot);
    return item ? { ...item } : null;
  }

  transferTo(target: Inventory, itemId: string, quantity = 1): number {
    const available = Math.min(quantity, this.getCount(itemId));
    if (available === 0) return 0;
    const added = target.addItem(itemId, available);
    if (added > 0) this.removeItem(itemId, added);
    return added;
  }

  serialize(): SerializedInventory {
    return {
      capacity: this.capacity,
      maxWeight: this.maxWeight,
      slots: this.slots.map((s) => (s ? { ...s } : null)),
      equipment: Object.fromEntries([...this.equipment.entries()].map(([k, v]) => [k, { ...v }])),
    };
  }

  static deserialize(registry: ItemRegistry, data: SerializedInventory): Inventory {
    const inv = new Inventory(registry, { capacity: data.capacity, maxWeight: data.maxWeight });
    for (let i = 0; i < Math.min(inv.capacity, data.slots.length); i++) {
      const slot = data.slots[i];
      inv.slots[i] = slot ? { ...slot } : null;
    }
    for (const [slotName, stack] of Object.entries(data.equipment)) {
      inv.equipment.set(slotName, { ...stack });
    }
    return inv;
  }
}
