import { clamp } from '@aether3d/math';
import { Vector3 } from '@aether3d/math';
import { InputManager } from './InputManager.js';

export interface EquipmentItemSpec {
  readonly id: string;
  readonly slot: 'primary_weapon' | 'secondary_weapon' | 'armor' | 'gadget';
  readonly displayName: string;
  readonly modifiers?: Record<string, number>;
}

/**
 * Equipment manager supporting weapon/armor/gadget slots and additive stat modifiers.
 */
export class EquipmentLoadout {
  private readonly slots = new Map<EquipmentItemSpec['slot'], EquipmentItemSpec>();

  equip(item: EquipmentItemSpec): EquipmentItemSpec | undefined {
    const prev = this.slots.get(item.slot);
    this.slots.set(item.slot, item);
    return prev;
  }

  unequip(slot: EquipmentItemSpec['slot']): EquipmentItemSpec | undefined {
    const prev = this.slots.get(slot);
    this.slots.delete(slot);
    return prev;
  }

  getEquipped(slot: EquipmentItemSpec['slot']): EquipmentItemSpec | undefined {
    return this.slots.get(slot);
  }

  getStatBonus(statName: string): number {
    let total = 0;
    for (const item of this.slots.values()) {
      total += item.modifiers?.[statName] ?? 0;
    }
    return total;
  }
}

export interface DamageEvent {
  readonly amount: number;
  readonly remainingHp: number;
  readonly shieldAbsorbed: number;
  readonly killed: boolean;
}

/**
 * Reusable health, shield, and armor resistance component for players, AI, and vehicles.
 */
export class HealthAndDamageComponent {
  hp: number;
  shield: number;
  dead = false;

  constructor(
    readonly maxHp = 100,
    readonly maxShield = 50,
    public armorReduction = 0, // [0..0.8]
  ) {
    this.hp = maxHp;
    this.shield = maxShield;
  }

  applyDamage(rawAmount: number): DamageEvent {
    if (this.dead || rawAmount <= 0) {
      return { amount: 0, remainingHp: this.hp, shieldAbsorbed: 0, killed: this.dead };
    }
    const reduced = rawAmount * (1 - clamp(this.armorReduction, 0, 0.85));
    const absorbed = Math.min(this.shield, reduced);
    this.shield -= absorbed;
    const hpDmg = reduced - absorbed;
    this.hp = Math.max(0, this.hp - hpDmg);
    if (this.hp <= 0) this.dead = true;
    return { amount: hpDmg, remainingHp: this.hp, shieldAbsorbed: absorbed, killed: this.dead };
  }

  heal(amount: number): void {
    if (this.dead || amount <= 0) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }
}

export interface CheckpointSnapshot {
  readonly id: string;
  readonly timestampMs: number;
  readonly position: readonly [number, number, number];
  readonly hp: number;
  readonly shield: number;
  readonly state: Record<string, unknown>;
}

export class CheckpointManager {
  private readonly checkpoints: CheckpointSnapshot[] = [];

  saveCheckpoint(id: string, pos: Vector3, hp: number, shield: number, state: Record<string, unknown> = {}): CheckpointSnapshot {
    const snap: CheckpointSnapshot = {
      id,
      timestampMs: Date.now(),
      position: [pos.x, pos.y, pos.z],
      hp,
      shield,
      state: { ...state },
    };
    this.checkpoints.push(snap);
    return snap;
  }

  getLatest(): CheckpointSnapshot | null {
    return this.checkpoints.length > 0 ? this.checkpoints[this.checkpoints.length - 1]! : null;
  }
}

export class InteractableRegistry {
  private readonly items = new Map<string, { id: string; label: string; position: Vector3; radius: number; onInteract: () => void }>();

  register(id: string, label: string, position: Vector3, radius: number, onInteract: () => void): void {
    this.items.set(id, { id, label, position: position.clone(), radius: Math.max(0.2, radius), onInteract });
  }

  findNearest(viewerPos: Vector3): { id: string; label: string; distance: number } | null {
    let best: { id: string; label: string; distance: number } | null = null;
    for (const item of this.items.values()) {
      const dist = viewerPos.distanceTo(item.position);
      if (dist <= item.radius && (!best || dist < best.distance)) {
        best = { id: item.id, label: item.label, distance: dist };
      }
    }
    return best;
  }

  trigger(id: string): boolean {
    const item = this.items.get(id);
    if (!item) return false;
    item.onInteract();
    return true;
  }
}

/**
 * Rebindable key/source mapping layer cleanly wrapping InputManager actions.
 */
export function rebindInputAction(input: InputManager, action: string, newKeyCode: string): void {
  input.unbindAction(action);
  input.bindKey(action, newKeyCode);
}
