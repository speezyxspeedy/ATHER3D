# `@aether3d/save`

Versioned save slots, autosave, integrity checksums, migration hooks, and pluggable storage backends for Aether3D:

- `SaveManager<T>`: saves/loads versioned envelopes with FNV-1a corruption detection, migration hooks, and autosave slot support.
- `SaveStorageBackend`: `MemorySaveStorage` and `LocalStorageSaveStorage`.
