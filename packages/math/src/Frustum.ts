import { Matrix4 } from './Matrix4.js';
import { Box3, Plane, Sphere } from './Spatial.js';
import { Vector3 } from './Vector3.js';

export class Frustum {
  readonly planes = Array.from({ length: 6 }, () => new Plane());

  setFromProjectionMatrix(matrix: Matrix4): this {
    const e = matrix.elements;
    const row4 = [e[3]!, e[7]!, e[11]!, e[15]!];
    const rows = [
      [e[0]!, e[4]!, e[8]!, e[12]!],
      [e[1]!, e[5]!, e[9]!, e[13]!],
      [e[2]!, e[6]!, e[10]!, e[14]!],
    ];
    const combinations: ReadonlyArray<readonly [number, 0 | 1 | 2]> = [
      [1, 0], [-1, 0], [1, 1], [-1, 1], [1, 2], [-1, 2],
    ];
    for (let i = 0; i < combinations.length; i++) {
      const [sign, rowIndex] = combinations[i]!;
      const row = rows[rowIndex]!;
      this.planes[i]!.set(
        new Vector3(row4[0]! + sign * row[0]!, row4[1]! + sign * row[1]!, row4[2]! + sign * row[2]!),
        row4[3]! + sign * row[3]!,
      ).normalize();
    }
    return this;
  }

  intersectsSphere(sphere: Sphere): boolean {
    return this.planes.every((plane) => plane.distanceToPoint(sphere.center) >= -sphere.radius);
  }

  intersectsBox(box: Box3): boolean {
    for (const plane of this.planes) {
      const point = new Vector3(
        plane.normal.x >= 0 ? box.max.x : box.min.x,
        plane.normal.y >= 0 ? box.max.y : box.min.y,
        plane.normal.z >= 0 ? box.max.z : box.min.z,
      );
      if (plane.distanceToPoint(point) < 0) return false;
    }
    return true;
  }
}
