import { Box3, Matrix3, Matrix4, Sphere, Vector3 } from '@aether3d/math';
import { BufferAttribute, type AttributeArray } from './BufferAttribute.js';

export class BufferGeometry {
  readonly attributes = new Map<string, BufferAttribute>();
  readonly metadata: Record<string, unknown> = {};
  readonly dirtyAttributes = new Set<string>();
  index: Uint16Array | Uint32Array | null = null;
  indexDirty = false;
  readonly boundingBox = new Box3();
  readonly boundingSphere = new Sphere();
  disposed = false;
  boundsDirty = true;
  version = 0;
  private readonly disposeListeners = new Set<() => void>();

  get needsGpuSync(): boolean {
    return this.dirtyAttributes.size > 0 || this.indexDirty;
  }

  clearGpuSyncFlags(): void {
    this.dirtyAttributes.clear();
    this.indexDirty = false;
  }

  setAttribute(name: string, attribute: BufferAttribute): this {
    this.assertActive();
    if (!name.trim()) throw new TypeError('Attribute name cannot be empty.');
    this.attributes.set(name, attribute);
    this.dirtyAttributes.add(name);
    this.version++;
    this.boundsDirty = true;
    return this;
  }

  getAttribute(name: string): BufferAttribute | undefined { return this.attributes.get(name); }

  setCustomChannel(name: string, data: AttributeArray, itemSize: number, normalized = false): this {
    return this.setAttribute(name, new BufferAttribute(data, itemSize, normalized));
  }

  setUvChannel(channelIndex: number, uvs: Float32Array): this {
    if (!Number.isInteger(channelIndex) || channelIndex < 0) {
      throw new RangeError('UV channel index must be a non-negative integer.');
    }
    const name = channelIndex === 0 ? 'uv' : `uv${channelIndex}`;
    return this.setAttribute(name, new BufferAttribute(uvs, 2));
  }

  getUvChannel(channelIndex: number): BufferAttribute | undefined {
    return this.attributes.get(channelIndex === 0 ? 'uv' : `uv${channelIndex}`);
  }

  setColorAttribute(colors: Float32Array | Uint8Array, channelIndex = 0, itemSize = 3): this {
    const name = channelIndex === 0 ? 'color' : `color${channelIndex}`;
    return this.setAttribute(name, new BufferAttribute(colors, itemSize, !(colors instanceof Float32Array)));
  }

  setIndex(indices: ArrayLike<number> | Uint16Array | Uint32Array): this {
    this.assertActive();
    let maxIndex = 0;
    for (let i = 0; i < indices.length; i++) {
      const index = indices[i]!;
      if (!Number.isInteger(index) || index < 0) throw new RangeError(`Invalid geometry index ${index}.`);
      maxIndex = Math.max(maxIndex, index);
    }
    this.index = indices instanceof Uint16Array || indices instanceof Uint32Array
      ? indices
      : maxIndex <= 0xffff
        ? Uint16Array.from(indices)
        : Uint32Array.from(indices);
    this.indexDirty = true;
    this.version++;
    return this;
  }

  computeVertexNormals(): this {
    const position = this.attributes.get('position');
    if (!position || position.itemSize < 3) throw new Error('Normal generation requires a position attribute with xyz components.');
    const vertexCount = position.count;
    const normals = new Float32Array(vertexCount * 3);
    const indices = this.index;
    const triangleCount = indices ? Math.floor(indices.length / 3) : Math.floor(vertexCount / 3);
    for (let triangle = 0; triangle < triangleCount; triangle++) {
      const ia = indices ? indices[triangle * 3]! : triangle * 3;
      const ib = indices ? indices[triangle * 3 + 1]! : triangle * 3 + 1;
      const ic = indices ? indices[triangle * 3 + 2]! : triangle * 3 + 2;
      if (ia >= vertexCount || ib >= vertexCount || ic >= vertexCount) {
        throw new RangeError('Geometry index exceeds its position attribute.');
      }
      const a = ia * position.itemSize; const b = ib * position.itemSize; const c = ic * position.itemSize;
      const ax = position.array[a]!; const ay = position.array[a + 1]!; const az = position.array[a + 2]!;
      const abx = position.array[b]! - ax; const aby = position.array[b + 1]! - ay; const abz = position.array[b + 2]! - az;
      const acx = position.array[c]! - ax; const acy = position.array[c + 1]! - ay; const acz = position.array[c + 2]! - az;
      const nx = aby * acz - abz * acy; const ny = abz * acx - abx * acz; const nz = abx * acy - aby * acx;
      for (const vertex of [ia, ib, ic]) {
        const offset = vertex * 3;
        normals[offset] = normals[offset]! + nx;
        normals[offset + 1] = normals[offset + 1]! + ny;
        normals[offset + 2] = normals[offset + 2]! + nz;
      }
    }
    for (let i = 0; i < normals.length; i += 3) {
      const length = Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!);
      if (length > 0) {
        normals[i] = normals[i]! / length;
        normals[i + 1] = normals[i + 1]! / length;
        normals[i + 2] = normals[i + 2]! / length;
      }
    }
    this.setAttribute('normal', new BufferAttribute(normals, 3));
    return this;
  }

  computeTangents(): this {
    const position = this.attributes.get('position');
    const normal = this.attributes.get('normal');
    const uv = this.attributes.get('uv');
    if (!position || !normal || !uv ||
        position.itemSize < 3 || normal.itemSize < 3 || uv.itemSize < 2) {
      throw new Error('Tangent generation requires position, normal, and uv attributes.');
    }
    const indices = this.index;
    const triangleCount = indices ? Math.floor(indices.length / 3) : Math.floor(position.count / 3);
    if (normal.count !== position.count || uv.count !== position.count ||
        (indices ? indices.length % 3 !== 0 : position.count % 3 !== 0)) {
      throw new Error('Tangent generation requires matching attribute counts and complete triangles.');
    }

    const tan1 = new Float32Array(position.count * 3);
    const tan2 = new Float32Array(position.count * 3);
    for (let triangle = 0; triangle < triangleCount; triangle++) {
      const ia = indices ? indices[triangle * 3]! : triangle * 3;
      const ib = indices ? indices[triangle * 3 + 1]! : triangle * 3 + 1;
      const ic = indices ? indices[triangle * 3 + 2]! : triangle * 3 + 2;
      if (ia >= position.count || ib >= position.count || ic >= position.count) {
        throw new RangeError('Geometry index exceeds its position attribute.');
      }
      const a = ia * position.itemSize; const b = ib * position.itemSize; const c = ic * position.itemSize;
      const ua = ia * uv.itemSize; const ub = ib * uv.itemSize; const uc = ic * uv.itemSize;
      const x1 = position.array[b]! - position.array[a]!;
      const x2 = position.array[c]! - position.array[a]!;
      const y1 = position.array[b + 1]! - position.array[a + 1]!;
      const y2 = position.array[c + 1]! - position.array[a + 1]!;
      const z1 = position.array[b + 2]! - position.array[a + 2]!;
      const z2 = position.array[c + 2]! - position.array[a + 2]!;
      const s1 = uv.array[ub]! - uv.array[ua]!;
      const s2 = uv.array[uc]! - uv.array[ua]!;
      const t1 = uv.array[ub + 1]! - uv.array[ua + 1]!;
      const t2 = uv.array[uc + 1]! - uv.array[ua + 1]!;
      const determinant = s1 * t2 - s2 * t1;
      if (Math.abs(determinant) < Number.EPSILON) continue;
      const inverse = 1 / determinant;
      const sdir = [(t2 * x1 - t1 * x2) * inverse, (t2 * y1 - t1 * y2) * inverse, (t2 * z1 - t1 * z2) * inverse];
      const tdir = [(s1 * x2 - s2 * x1) * inverse, (s1 * y2 - s2 * y1) * inverse, (s1 * z2 - s2 * z1) * inverse];
      for (const index of [ia, ib, ic]) {
        const offset = index * 3;
        for (let axis = 0; axis < 3; axis++) {
          tan1[offset + axis] = tan1[offset + axis]! + sdir[axis]!;
          tan2[offset + axis] = tan2[offset + axis]! + tdir[axis]!;
        }
      }
    }

    const tangents = new Float32Array(position.count * 4);
    for (let vertex = 0; vertex < position.count; vertex++) {
      const offset = vertex * 3; const tangentOffset = vertex * 4;
      const nx = normal.array[vertex * normal.itemSize]!;
      const ny = normal.array[vertex * normal.itemSize + 1]!;
      const nz = normal.array[vertex * normal.itemSize + 2]!;
      const tx = tan1[offset]!; const ty = tan1[offset + 1]!; const tz = tan1[offset + 2]!;
      const projection = nx * tx + ny * ty + nz * tz;
      let x = tx - nx * projection; let y = ty - ny * projection; let z = tz - nz * projection;
      const length = Math.hypot(x, y, z);
      if (length > 0) { x /= length; y /= length; z /= length; }
      else { x = 0; y = 0; z = 0; }
      const handedness = (ny * tz - nz * ty) * tan2[offset]! +
        (nz * tx - nx * tz) * tan2[offset + 1]! +
        (nx * ty - ny * tx) * tan2[offset + 2]! < 0 ? -1 : 1;
      tangents[tangentOffset] = x; tangents[tangentOffset + 1] = y;
      tangents[tangentOffset + 2] = z; tangents[tangentOffset + 3] = handedness;
    }
    this.setAttribute('tangent', new BufferAttribute(tangents, 4));
    return this;
  }

  computeBitangents(): this {
    if (!this.attributes.get('tangent')) {
      this.computeTangents();
    }
    const normal = this.attributes.get('normal')!;
    const tangent = this.attributes.get('tangent')!;
    const bitangents = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i++) {
      const nx = normal.array[i * normal.itemSize]!;
      const ny = normal.array[i * normal.itemSize + 1]!;
      const nz = normal.array[i * normal.itemSize + 2]!;
      const tx = tangent.array[i * 4]!;
      const ty = tangent.array[i * 4 + 1]!;
      const tz = tangent.array[i * 4 + 2]!;
      const tw = tangent.array[i * 4 + 3] ?? 1;
      const bx = (ny * tz - nz * ty) * tw;
      const by = (nz * tx - nx * tz) * tw;
      const bz = (nx * ty - ny * tx) * tw;
      const len = Math.hypot(bx, by, bz) || 1;
      bitangents[i * 3] = bx / len;
      bitangents[i * 3 + 1] = by / len;
      bitangents[i * 3 + 2] = bz / len;
    }
    this.setAttribute('bitangent', new BufferAttribute(bitangents, 3));
    return this;
  }

  clone(): BufferGeometry {
    this.assertActive();
    const clone = new BufferGeometry();
    Object.assign(clone.metadata, structuredCloneSafe(this.metadata));
    for (const [name, attribute] of this.attributes) {
      clone.setAttribute(name, new BufferAttribute(attribute.array.slice() as AttributeArray, attribute.itemSize, attribute.normalized));
    }
    if (this.index) clone.setIndex(this.index.slice());
    if (!this.boundsDirty) {
      clone.boundingBox.min.copy(this.boundingBox.min);
      clone.boundingBox.max.copy(this.boundingBox.max);
      clone.boundingSphere.center.copy(this.boundingSphere.center);
      clone.boundingSphere.radius = this.boundingSphere.radius;
      clone.boundsDirty = false;
    }
    return clone;
  }

  markNeedsUpdate(): this {
    this.assertActive();
    this.version++;
    this.boundsDirty = true;
    return this;
  }

  onDispose(listener: () => void): () => void {
    this.assertActive();
    this.disposeListeners.add(listener);
    return () => this.disposeListeners.delete(listener);
  }

  computeBoundingBox(): this {
    const position = this.attributes.get('position');
    if (!position || position.itemSize < 3) throw new Error('Bounding box requires a position attribute with xyz components.');
    this.boundingBox.makeEmpty();
    for (let i = 0; i < position.count; i++) {
      const offset = i * position.itemSize;
      this.boundingBox.expandByPoint(new Vector3(position.array[offset]!, position.array[offset + 1]!, position.array[offset + 2]!));
    }
    this.boundsDirty = false;
    return this;
  }

  computeBoundingSphere(): this {
    this.computeBoundingBox();
    this.boundingBox.getBoundingSphere(this.boundingSphere);
    return this;
  }

  applyMatrix4(matrix: Matrix4): this {
    this.assertActive();
    const position = this.attributes.get('position');
    if (!position || position.itemSize < 3 || !(position.array instanceof Float32Array)) {
      throw new Error('Matrix transforms require a Float32 xyz position attribute.');
    }
    const normal = this.attributes.get('normal');
    const normalMatrix = normal ? new Matrix3().getNormalMatrix(matrix) : undefined;
    for (let i = 0; i < position.count; i++) {
      const offset = i * position.itemSize;
      const point = new Vector3(position.array[offset]!, position.array[offset + 1]!, position.array[offset + 2]!).applyMatrix4(matrix);
      position.array[offset] = point.x; position.array[offset + 1] = point.y; position.array[offset + 2] = point.z;
      if (normal && normal.itemSize >= 3 && normal.array instanceof Float32Array && normalMatrix) {
        const normalOffset = i * normal.itemSize;
        const e = normalMatrix.elements;
        const x = normal.array[normalOffset]!; const y = normal.array[normalOffset + 1]!; const z = normal.array[normalOffset + 2]!;
        const transformed = new Vector3(
          e[0]! * x + e[3]! * y + e[6]! * z,
          e[1]! * x + e[4]! * y + e[7]! * z,
          e[2]! * x + e[5]! * y + e[8]! * z,
        ).normalize();
        normal.array[normalOffset] = transformed.x;
        normal.array[normalOffset + 1] = transformed.y;
        normal.array[normalOffset + 2] = transformed.z;
      }
    }
    this.version++;
    this.boundsDirty = true;
    return this.computeBoundingSphere();
  }

  merge(other: BufferGeometry): this {
    this.assertActive();
    other.assertActive();
    const position = this.attributes.get('position');
    const otherPosition = other.attributes.get('position');
    if (!position || !otherPosition || position.itemSize !== otherPosition.itemSize) {
      throw new Error('Merged geometries must both have compatible position attributes.');
    }
    if (this.attributes.size !== other.attributes.size) throw new Error('Merged geometries must have identical attributes.');
    const vertexOffset = position.count;
    for (const [name, attribute] of this.attributes) {
      const otherAttribute = other.attributes.get(name);
      if (!otherAttribute || attribute.itemSize !== otherAttribute.itemSize ||
          attribute.array.constructor !== otherAttribute.array.constructor) {
        throw new Error(`Merged geometry attribute "${name}" is incompatible.`);
      }
      const combined = new (attribute.array.constructor as AttributeArrayConstructor)(
        attribute.array.length + otherAttribute.array.length,
      );
      combined.set(attribute.array);
      combined.set(otherAttribute.array, attribute.array.length);
      this.attributes.set(name, new BufferAttribute(combined, attribute.itemSize, attribute.normalized));
    }
    const leftIndices = this.index ?? Uint32Array.from({ length: position.count }, (_, index) => index);
    const rightIndices = other.index ?? Uint32Array.from({ length: otherPosition.count }, (_, index) => index);
    const mergedIndices = new Uint32Array(leftIndices.length + rightIndices.length);
    mergedIndices.set(leftIndices);
    for (let i = 0; i < rightIndices.length; i++) mergedIndices[leftIndices.length + i] = rightIndices[i]! + vertexOffset;
    this.setIndex(mergedIndices);
    return this.computeBoundingSphere();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.version++;
    for (const listener of [...this.disposeListeners]) listener();
    this.disposeListeners.clear();
    this.attributes.clear();
    this.index = null;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('This geometry has been disposed.');
  }
}

type AttributeArrayConstructor = {
  new(length: number): AttributeArray;
};

function structuredCloneSafe(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = Array.isArray(v) ? [...v] : v && typeof v === 'object' ? { ...(v as Record<string, unknown>) } : v;
  }
  return out;
}
