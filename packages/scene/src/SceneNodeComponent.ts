import { type Entity, World } from '@aether3d/ecs';
import { SceneNode } from './SceneNode.js';

export class SceneNodeComponent {
  constructor(readonly node: SceneNode) {}
}

export function attachSceneNode(world: World, entity: Entity, node: SceneNode): SceneNodeComponent {
  const component = new SceneNodeComponent(node);
  world.setComponent(entity, SceneNodeComponent, component);
  return component;
}
