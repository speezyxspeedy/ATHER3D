import { Matrix4, Ray, Vector3 } from '@aether3d/math';
import { Camera, OrthographicCamera, PerspectiveCamera } from './Camera.js';
import { Mesh } from './Mesh.js';
import { SceneNode } from './SceneNode.js';

export interface RaycastIntersection {
  distance: number;
  point: Vector3;
  faceIndex: number;
  object: SceneNode;
  normal?: Vector3;
}

export class Raycaster {
  readonly ray: Ray;
  near: number;
  far: number;

  constructor(
    origin = new Vector3(),
    direction = new Vector3(0, 0, -1),
    near = 0,
    far = Infinity,
  ) {
    this.ray = new Ray(origin.clone(), direction.clone().normalize());
    this.near = near;
    this.far = far;
  }

  set(origin: Vector3, direction: Vector3): void {
    this.ray.origin.copy(origin);
    this.ray.direction.copy(direction).normalize();
  }

  setFromCamera(ndcX: number, ndcY: number, camera: Camera): void {
    camera.updateWorldMatrix(false);
    camera.updateProjectionMatrix();
    const invProj = camera.projectionMatrix.clone().invert();
    if (camera instanceof PerspectiveCamera) {
      this.ray.origin.set(
        camera.worldMatrix.elements[12]!,
        camera.worldMatrix.elements[13]!,
        camera.worldMatrix.elements[14]!,
      );
      const target = new Vector3(ndcX, ndcY, 0.5)
        .applyMatrix4(invProj)
        .applyMatrix4(camera.worldMatrix);
      this.ray.direction.copy(target).sub(this.ray.origin).normalize();
    } else if (camera instanceof OrthographicCamera) {
      this.ray.origin
        .set(ndcX, ndcY, -1)
        .applyMatrix4(invProj)
        .applyMatrix4(camera.worldMatrix);
      this.ray.direction.set(0, 0, -1).transformDirection(camera.worldMatrix).normalize();
    } else {
      const target = new Vector3(ndcX, ndcY, 0.5)
        .applyMatrix4(invProj)
        .applyMatrix4(camera.worldMatrix);
      this.ray.origin.set(
        camera.worldMatrix.elements[12]!,
        camera.worldMatrix.elements[13]!,
        camera.worldMatrix.elements[14]!,
      );
      this.ray.direction.copy(target).sub(this.ray.origin).normalize();
    }
  }

  intersectObject(object: SceneNode, recursive = true): RaycastIntersection[] {
    const results: RaycastIntersection[] = [];
    const visit = (node: SceneNode): void => {
      if (!node.visible) return;
      if (node instanceof Mesh) {
        this.intersectMesh(node, results);
      }
      if (recursive) {
        for (const child of node.children) visit(child);
      }
    };
    visit(object);
    results.sort((a, b) => a.distance - b.distance);
    return results;
  }

  intersectObjects(objects: readonly SceneNode[], recursive = true): RaycastIntersection[] {
    const results: RaycastIntersection[] = [];
    for (const obj of objects) {
      results.push(...this.intersectObject(obj, recursive));
    }
    results.sort((a, b) => a.distance - b.distance);
    return results;
  }

  private intersectMesh(mesh: Mesh, results: RaycastIntersection[]): void {
    const geometry = mesh.geometry;
    if (geometry.disposed) return;
    const pos = geometry.getAttribute('position');
    if (!pos || pos.itemSize < 3 || pos.count === 0) return;

    mesh.updateWorldMatrix(false);
    const invWorld = new Matrix4().copy(mesh.worldMatrix).invert();
    const localOrigin = this.ray.origin.clone().applyMatrix4(invWorld);
    const localDirection = this.ray.direction.clone().transformDirection(invWorld).normalize();
    const localRay = new Ray(localOrigin, localDirection);

    if (geometry.boundsDirty) geometry.computeBoundingSphere();
    if (localRay.intersectSphere(geometry.boundingSphere) === null) return;

    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const wa = new Vector3();
    const wb = new Vector3();
    const wc = new Vector3();
    const indexCount = geometry.index ? geometry.index.length : pos.count;
    const triCount = Math.floor(indexCount / 3);

    for (let t = 0; t < triCount; t++) {
      const ia = geometry.index ? geometry.index[t * 3]! : t * 3;
      const ib = geometry.index ? geometry.index[t * 3 + 1]! : t * 3 + 1;
      const ic = geometry.index ? geometry.index[t * 3 + 2]! : t * 3 + 2;

      a.set(pos.array[ia * 3]!, pos.array[ia * 3 + 1]!, pos.array[ia * 3 + 2]!);
      b.set(pos.array[ib * 3]!, pos.array[ib * 3 + 1]!, pos.array[ib * 3 + 2]!);
      c.set(pos.array[ic * 3]!, pos.array[ic * 3 + 1]!, pos.array[ic * 3 + 2]!);

      const hitLocal = intersectTriangle(localOrigin, localDirection, a, b, c);
      if (!hitLocal) continue;
      const worldPoint = hitLocal.applyMatrix4(mesh.worldMatrix);
      const distance = worldPoint.distanceTo(this.ray.origin);
      if (distance < this.near || distance > this.far) continue;
      wa.copy(a).applyMatrix4(mesh.worldMatrix);
      wb.copy(b).applyMatrix4(mesh.worldMatrix);
      wc.copy(c).applyMatrix4(mesh.worldMatrix);
      const worldNormal = new Vector3().copy(wb).sub(wa).cross(wc.sub(wa)).normalize();
      if (worldNormal.lengthSquared() < 1e-10) {
        worldNormal.copy(this.ray.direction).multiplyScalar(-1);
      }
      results.push({ distance, point: worldPoint, faceIndex: t, object: mesh, normal: worldNormal });
    }
  }
}

function intersectTriangle(
  origin: Vector3,
  direction: Vector3,
  a: Vector3,
  b: Vector3,
  c: Vector3,
): Vector3 | null {
  const edge1 = b.clone().sub(a);
  const edge2 = c.clone().sub(a);
  const pvec = direction.clone().cross(edge2);
  const det = edge1.dot(pvec);
  if (Math.abs(det) < 1e-8) return null;
  const invDet = 1 / det;
  const tvec = origin.clone().sub(a);
  const u = tvec.dot(pvec) * invDet;
  if (u < 0 || u > 1) return null;
  const qvec = tvec.clone().cross(edge1);
  const v = direction.dot(qvec) * invDet;
  if (v < 0 || u + v > 1) return null;
  const t = edge2.dot(qvec) * invDet;
  if (t < 0) return null;
  return origin.clone().add(direction.clone().multiplyScalar(t));
}
