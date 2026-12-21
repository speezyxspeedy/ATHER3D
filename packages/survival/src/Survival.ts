import { EventEmitter } from '@aether3d/core';
import type { Inventory } from '@aether3d/inventory';

export interface SurvivalStatsOptions {
  maxHealth?: number;
  maxArmor?: number;
  maxStamina?: number;
  maxHunger?: number;
  maxThirst?: number;
  hungerDrainPerSecond?: number;
  thirstDrainPerSecond?: number;
  staminaRegenPerSecond?: number;
}

interface SurvivalEvents {
  damaged: [amount: number, remainingHealth: number];
  died: [];
  respawned: [];
}

export class SurvivalStats {
  readonly events = new EventEmitter<SurvivalEvents>();
  readonly maxHealth: number;
  readonly maxArmor: number;
  readonly maxStamina: number;
  readonly maxHunger: number;
  readonly maxThirst: number;

  health: number;
  armor: number;
  stamina: number;
  hunger: number;
  thirst: number;
  temperature = 37;
  oxygen = 100;

  hungerDrainPerSecond: number;
  thirstDrainPerSecond: number;
  staminaRegenPerSecond: number;

  constructor(options: SurvivalStatsOptions = {}) {
    this.maxHealth = options.maxHealth ?? 100;
    this.maxArmor = options.maxArmor ?? 100;
    this.maxStamina = options.maxStamina ?? 100;
    this.maxHunger = options.maxHunger ?? 100;
    this.maxThirst = options.maxThirst ?? 100;
    this.hungerDrainPerSecond = options.hungerDrainPerSecond ?? 0.25;
    this.thirstDrainPerSecond = options.thirstDrainPerSecond ?? 0.4;
    this.staminaRegenPerSecond = options.staminaRegenPerSecond ?? 12;

    this.health = this.maxHealth;
    this.armor = 0;
    this.stamina = this.maxStamina;
    this.hunger = this.maxHunger;
    this.thirst = this.maxThirst;
  }

  get isAlive(): boolean {
    return this.health > 0;
  }

  applyDamage(rawDamage: number): number {
    if (!Number.isFinite(rawDamage) || rawDamage < 0) {
      throw new RangeError('Damage must be non-negative.');
    }
    if (!this.isAlive) return 0;

    const armorAbsorb = Math.min(this.armor, rawDamage * 0.5);
    this.armor = Math.max(0, this.armor - armorAbsorb);
    const effective = Math.max(0, rawDamage - armorAbsorb);
    this.health = Math.max(0, this.health - effective);
    this.events.emit('damaged', effective, this.health);
    if (this.health === 0) this.events.emit('died');
    return effective;
  }

  heal(amount: number): void {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Heal amount must be non-negative.');
    if (!this.isAlive) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  consumeStamina(amount: number): boolean {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Stamina cost must be non-negative.');
    if (this.stamina < amount) return false;
    this.stamina -= amount;
    return true;
  }

  eat(amount: number): void {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Eat amount must be non-negative.');
    this.hunger = Math.min(this.maxHunger, this.hunger + amount);
  }

  drink(amount: number): void {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Drink amount must be non-negative.');
    this.thirst = Math.min(this.maxThirst, this.thirst + amount);
  }

  update(deltaSeconds: number, sprinting = false): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError('SurvivalStats deltaSeconds must be non-negative.');
    }
    if (!this.isAlive) return;

    this.hunger = Math.max(0, this.hunger - this.hungerDrainPerSecond * deltaSeconds);
    this.thirst = Math.max(0, this.thirst - this.thirstDrainPerSecond * deltaSeconds);

    if (!sprinting) {
      this.stamina = Math.min(this.maxStamina, this.stamina + this.staminaRegenPerSecond * deltaSeconds);
    }

    if (this.hunger === 0 || this.thirst === 0) {
      this.applyDamage(2 * deltaSeconds);
    }
  }

  respawn(): void {
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.hunger = this.maxHunger;
    this.thirst = this.maxThirst;
    this.oxygen = 100;
    this.events.emit('respawned');
  }
}

export interface CraftingIngredient {
  readonly itemId: string;
  readonly quantity: number;
}

export interface CraftingRecipe {
  readonly id: string;
  readonly ingredients: readonly CraftingIngredient[];
  readonly outputItemId: string;
  readonly outputQuantity: number;
  readonly durationSeconds?: number;
}

interface ActiveCraft {
  recipe: CraftingRecipe;
  elapsed: number;
  duration: number;
}

interface CraftingEvents {
  completed: [recipeId: string, outputItemId: string, quantity: number];
}

export class CraftingStation {
  readonly events = new EventEmitter<CraftingEvents>();
  private readonly recipes = new Map<string, CraftingRecipe>();
  private activeCraft: ActiveCraft | null = null;

  registerRecipe(recipe: CraftingRecipe): this {
    if (!recipe.id.trim()) throw new TypeError('Recipe id cannot be empty.');
    if (this.recipes.has(recipe.id)) throw new Error(`Recipe "${recipe.id}" is already registered.`);
    this.recipes.set(recipe.id, recipe);
    return this;
  }

  get isCrafting(): boolean {
    return this.activeCraft !== null;
  }

  get progress(): number {
    if (!this.activeCraft) return 0;
    return this.activeCraft.duration <= 0
      ? 1
      : Math.min(1, this.activeCraft.elapsed / this.activeCraft.duration);
  }

  canCraft(recipeId: string, inventory: Inventory): boolean {
    const recipe = this.recipes.get(recipeId);
    if (!recipe) throw new Error(`Unknown recipe "${recipeId}".`);
    return recipe.ingredients.every((ing) => inventory.getCount(ing.itemId) >= ing.quantity);
  }

  startCraft(recipeId: string, inventory: Inventory): boolean {
    if (this.activeCraft) return false;
    const recipe = this.recipes.get(recipeId);
    if (!recipe) throw new Error(`Unknown recipe "${recipeId}".`);
    if (!this.canCraft(recipeId, inventory)) return false;

    for (const ing of recipe.ingredients) {
      inventory.removeItem(ing.itemId, ing.quantity);
    }
    const duration = recipe.durationSeconds ?? 0;
    if (duration <= 0) {
      inventory.addItem(recipe.outputItemId, recipe.outputQuantity);
      this.events.emit('completed', recipe.id, recipe.outputItemId, recipe.outputQuantity);
      return true;
    }

    this.activeCraft = { recipe, elapsed: 0, duration };
    return true;
  }

  update(deltaSeconds: number, inventory: Inventory): boolean {
    if (!this.activeCraft) return false;
    this.activeCraft.elapsed += deltaSeconds;
    if (this.activeCraft.elapsed >= this.activeCraft.duration) {
      const { recipe } = this.activeCraft;
      this.activeCraft = null;
      inventory.addItem(recipe.outputItemId, recipe.outputQuantity);
      this.events.emit('completed', recipe.id, recipe.outputItemId, recipe.outputQuantity);
      return true;
    }
    return false;
  }
}
