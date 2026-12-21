export type AttributeArray = Float32Array | Uint8Array | Uint16Array | Uint32Array;

export class BufferAttribute<ArrayType extends AttributeArray = AttributeArray> {
  constructor(
    public array: ArrayType,
    public itemSize: number,
    public normalized = false,
  ) {
    if (!Number.isInteger(itemSize) || itemSize < 1 || array.length % itemSize !== 0) {
      throw new RangeError('Attribute item size must be a positive integer dividing the array length.');
    }
  }

  get count(): number { return this.array.length / this.itemSize; }
}
