import { EventEmitter } from '@aether3d/core';

export type QuestStatus = 'available' | 'active' | 'completed';

export interface QuestObjectiveDefinition {
  readonly id: string;
  readonly description: string;
  readonly targetCount: number;
}

export interface QuestReward {
  readonly experience?: number;
  readonly items?: readonly { itemId: string; quantity: number }[];
}

export interface QuestDefinition {
  readonly id: string;
  readonly title: string;
  readonly prerequisites?: readonly string[];
  readonly objectives: readonly QuestObjectiveDefinition[];
  readonly reward?: QuestReward;
}

export interface ActiveQuestState {
  readonly questId: string;
  status: QuestStatus;
  progress: Record<string, number>;
}

export interface SerializedQuestState {
  quests: ActiveQuestState[];
}

export class QuestRegistry {
  private readonly quests = new Map<string, QuestDefinition>();

  register(definition: QuestDefinition): this {
    if (!definition.id.trim()) throw new TypeError('Quest id cannot be empty.');
    if (this.quests.has(definition.id)) {
      throw new Error(`Quest "${definition.id}" is already registered.`);
    }
    if (definition.objectives.length === 0) {
      throw new RangeError(`Quest "${definition.id}" must have at least one objective.`);
    }
    for (const obj of definition.objectives) {
      if (!Number.isInteger(obj.targetCount) || obj.targetCount < 1) {
        throw new RangeError(`Objective "${obj.id}" targetCount must be a positive integer.`);
      }
    }
    this.quests.set(definition.id, definition);
    return this;
  }

  get(questId: string): QuestDefinition {
    const def = this.quests.get(questId);
    if (!def) throw new Error(`Unknown quest "${questId}".`);
    return def;
  }

  has(questId: string): boolean {
    return this.quests.has(questId);
  }
}

interface QuestEvents {
  accepted: [questId: string];
  progressed: [questId: string, objectiveId: string, count: number];
  completed: [questId: string, reward: QuestReward | undefined];
}

export class QuestTracker {
  readonly events = new EventEmitter<QuestEvents>();
  private readonly states = new Map<string, ActiveQuestState>();

  constructor(private readonly registry: QuestRegistry) {}

  getStatus(questId: string): QuestStatus {
    return this.states.get(questId)?.status ?? 'available';
  }

  canAccept(questId: string): boolean {
    if (this.getStatus(questId) !== 'available') return false;
    const def = this.registry.get(questId);
    for (const prereq of def.prerequisites ?? []) {
      if (this.getStatus(prereq) !== 'completed') return false;
    }
    return true;
  }

  acceptQuest(questId: string): void {
    const def = this.registry.get(questId);
    if (!this.canAccept(questId)) {
      throw new Error(`Quest "${questId}" cannot be accepted (already active/completed or missing prerequisites).`);
    }
    const progress: Record<string, number> = {};
    for (const obj of def.objectives) progress[obj.id] = 0;
    this.states.set(questId, { questId, status: 'active', progress });
    this.events.emit('accepted', questId);
  }

  advanceObjective(questId: string, objectiveId: string, amount = 1): boolean {
    if (!Number.isInteger(amount) || amount < 1) {
      throw new RangeError('Objective advance amount must be a positive integer.');
    }
    const state = this.states.get(questId);
    if (!state || state.status !== 'active') return false;
    const def = this.registry.get(questId);
    const obj = def.objectives.find((o) => o.id === objectiveId);
    if (!obj) throw new Error(`Quest "${questId}" has no objective "${objectiveId}".`);

    const prev = state.progress[objectiveId] ?? 0;
    const next = Math.min(obj.targetCount, prev + amount);
    if (next === prev) return false;
    state.progress[objectiveId] = next;
    this.events.emit('progressed', questId, objectiveId, next);

    const allDone = def.objectives.every((o) => (state.progress[o.id] ?? 0) >= o.targetCount);
    if (allDone) {
      state.status = 'completed';
      this.events.emit('completed', questId, def.reward);
    }
    return true;
  }

  getObjectiveProgress(questId: string, objectiveId: string): number {
    return this.states.get(questId)?.progress[objectiveId] ?? 0;
  }

  serialize(): SerializedQuestState {
    return {
      quests: [...this.states.values()].map((s) => ({
        questId: s.questId,
        status: s.status,
        progress: { ...s.progress },
      })),
    };
  }

  loadSerialized(data: SerializedQuestState): void {
    this.states.clear();
    for (const entry of data.quests) {
      this.registry.get(entry.questId);
      this.states.set(entry.questId, {
        questId: entry.questId,
        status: entry.status,
        progress: { ...entry.progress },
      });
    }
  }
}
