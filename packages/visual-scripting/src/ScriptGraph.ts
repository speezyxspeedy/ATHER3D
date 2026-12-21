export interface ScriptNodeInstance {
  readonly id: string;
  readonly type: string;
  readonly properties: Record<string, unknown>;
}

export interface DataConnection {
  fromNode: string;
  fromPin: string;
  toNode: string;
  toPin: string;
}

export interface ExecConnection {
  fromNode: string;
  fromPin: string;
  toNode: string;
}

export interface SerializedScriptGraph {
  variables: Record<string, unknown>;
  nodes: ScriptNodeInstance[];
  execConnections: ExecConnection[];
  dataConnections: DataConnection[];
}

export interface ScriptNodeDefinition {
  readonly type: string;
  evaluate?(
    node: ScriptNodeInstance,
    inputs: Record<string, unknown>,
    graph: ScriptGraph,
  ): Record<string, unknown>;
  execute?(
    node: ScriptNodeInstance,
    inputs: Record<string, unknown>,
    graph: ScriptGraph,
    context: unknown,
  ): string | void;
}

export class ScriptGraph {
  private readonly definitions = new Map<string, ScriptNodeDefinition>();
  private readonly nodes = new Map<string, ScriptNodeInstance>();
  private readonly variables = new Map<string, unknown>();
  private readonly execLinks: ExecConnection[] = [];
  private readonly dataLinks: DataConnection[] = [];

  constructor(registerBuiltins = true) {
    if (registerBuiltins) {
      this.registerBuiltins();
    }
  }

  registerNodeType(definition: ScriptNodeDefinition): this {
    this.definitions.set(definition.type, definition);
    return this;
  }

  setVariable(name: string, value: unknown): void {
    this.variables.set(name, value);
  }

  getVariable<T = unknown>(name: string): T | undefined {
    return this.variables.get(name) as T | undefined;
  }

  addNode(id: string, type: string, properties: Record<string, unknown> = {}): ScriptNodeInstance {
    if (this.nodes.has(id)) throw new Error(`ScriptGraph node "${id}" already exists.`);
    if (!this.definitions.has(type)) throw new Error(`Unknown ScriptGraph node type "${type}".`);
    const node: ScriptNodeInstance = { id, type, properties: { ...properties } };
    this.nodes.set(id, node);
    return node;
  }

  connectExec(fromNode: string, fromPin: string, toNode: string): void {
    if (!this.nodes.has(fromNode) || !this.nodes.has(toNode)) {
      throw new Error('Both source and target nodes must exist in ScriptGraph.');
    }
    this.execLinks.push({ fromNode, fromPin, toNode });
  }

  connectData(fromNode: string, fromPin: string, toNode: string, toPin: string): void {
    if (!this.nodes.has(fromNode) || !this.nodes.has(toNode)) {
      throw new Error('Both source and target nodes must exist in ScriptGraph.');
    }
    this.dataLinks.push({ fromNode, fromPin, toNode, toPin });
  }

  trigger(eventName: string, context: unknown = {}, maxSteps = 256): number {
    let executed = 0;
    for (const node of this.nodes.values()) {
      if (node.type === 'OnEvent' && node.properties.event === eventName) {
        executed += this.runFrom(node.id, context, maxSteps);
      }
    }
    return executed;
  }

  serialize(): SerializedScriptGraph {
    return {
      variables: Object.fromEntries(this.variables.entries()),
      nodes: [...this.nodes.values()].map((n) => ({
        id: n.id,
        type: n.type,
        properties: { ...n.properties },
      })),
      execConnections: this.execLinks.map((l) => ({ ...l })),
      dataConnections: this.dataLinks.map((l) => ({ ...l })),
    };
  }

  static deserialize(data: SerializedScriptGraph, customTypes: ScriptNodeDefinition[] = []): ScriptGraph {
    const graph = new ScriptGraph(true);
    for (const def of customTypes) graph.registerNodeType(def);
    for (const [k, v] of Object.entries(data.variables)) graph.setVariable(k, v);
    for (const n of data.nodes) graph.addNode(n.id, n.type, n.properties);
    for (const e of data.execConnections) graph.connectExec(e.fromNode, e.fromPin, e.toNode);
    for (const d of data.dataConnections) graph.connectData(d.fromNode, d.fromPin, d.toNode, d.toPin);
    return graph;
  }

  private runFrom(startNodeId: string, context: unknown, maxSteps: number): number {
    const queue: string[] = [startNodeId];
    let steps = 0;
    while (queue.length > 0) {
      if (steps >= maxSteps) {
        throw new Error(`ScriptGraph execution exceeded maxSteps (${maxSteps}); possible infinite loop.`);
      }
      const nodeId = queue.shift()!;
      const node = this.nodes.get(nodeId);
      if (!node) continue;
      const def = this.definitions.get(node.type);
      if (!def?.execute) continue;

      steps++;
      const inputs = this.resolveInputs(nodeId, new Set());
      const outPin = def.execute(node, inputs, this, context);
      if (typeof outPin === 'string') {
        for (const link of this.execLinks) {
          if (link.fromNode === nodeId && link.fromPin === outPin) {
            queue.push(link.toNode);
          }
        }
      }
    }
    return steps;
  }

  private resolveInputs(nodeId: string, visiting: Set<string>): Record<string, unknown> {
    if (visiting.has(nodeId)) {
      throw new Error(`Circular data dependency detected at ScriptGraph node "${nodeId}".`);
    }
    visiting.add(nodeId);
    const result: Record<string, unknown> = {};
    for (const link of this.dataLinks) {
      if (link.toNode !== nodeId) continue;
      const srcNode = this.nodes.get(link.fromNode);
      if (!srcNode) continue;
      const srcDef = this.definitions.get(srcNode.type);
      if (!srcDef?.evaluate) continue;
      const srcInputs = this.resolveInputs(srcNode.id, visiting);
      const outputs = srcDef.evaluate(srcNode, srcInputs, this);
      result[link.toPin] = outputs[link.fromPin];
    }
    visiting.delete(nodeId);
    return result;
  }

  private registerBuiltins(): void {
    this.registerNodeType({
      type: 'OnEvent',
      execute: () => 'out',
    });
    this.registerNodeType({
      type: 'Branch',
      execute: (node, inputs) => {
        const cond = Boolean(inputs.condition ?? node.properties.condition);
        return cond ? 'true' : 'false';
      },
    });
    this.registerNodeType({
      type: 'GetVariable',
      evaluate: (node, _inputs, graph) => ({
        value: graph.getVariable(String(node.properties.name ?? '')),
      }),
    });
    this.registerNodeType({
      type: 'SetVariable',
      execute: (node, inputs, graph) => {
        const name = String(node.properties.name ?? '');
        const value = 'value' in inputs ? inputs.value : node.properties.value;
        graph.setVariable(name, value);
        return 'out';
      },
    });
    this.registerNodeType({
      type: 'MathAdd',
      evaluate: (node, inputs) => ({
        result: Number(inputs.a ?? node.properties.a ?? 0) + Number(inputs.b ?? node.properties.b ?? 0),
      }),
    });
    this.registerNodeType({
      type: 'Compare',
      evaluate: (node, inputs) => {
        const a = Number(inputs.a ?? node.properties.a ?? 0);
        const b = Number(inputs.b ?? node.properties.b ?? 0);
        const op = String(node.properties.op ?? '==');
        const result = op === '>' ? a > b : op === '<' ? a < b : op === '>=' ? a >= b : op === '<=' ? a <= b : a === b;
        return { result };
      },
    });
  }
}
