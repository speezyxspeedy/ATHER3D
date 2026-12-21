# `@aether3d/serialization`

Versioned scene serialization, migration, and deserialization for Aether3D:

- `SCENE_SCHEMA_VERSION`: current schema version (`1`).
- `serializeScene(scene)`: serializes `Scene`, hierarchy, transforms, `Mesh`, `BufferGeometry`, `Material` variants, `PerspectiveCamera`/`OrthographicCamera`, and `Light` subclasses into a JSON-safe payload.
- `migrateScenePayload(payload)`: validates and migrates legacy payloads to the current schema version.
- `deserializeScene(input)`: reconstructs a live `Scene` graph from a serialized object or JSON string.
