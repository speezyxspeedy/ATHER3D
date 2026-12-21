import { BoxGeometry, BufferGeometry } from '@aether3d/geometry';
import { Material, MeshLambertMaterial } from '@aether3d/materials';
import { Color } from '@aether3d/math';
import { SceneNode } from './SceneNode.js';

export class Mesh extends SceneNode {
  castShadow = false;
  receiveShadow = false;

  constructor(
    public geometry: BufferGeometry,
    public material: Material = new MeshLambertMaterial(),
  ) {
    super();
  }

  static createBox(options: { size?: number; color?: Color | number | string } = {}): Mesh {
    const size = options.size ?? 1;
    return new Mesh(new BoxGeometry(size, size, size), new MeshLambertMaterial(options.color ?? 0xffffff));
  }
}
