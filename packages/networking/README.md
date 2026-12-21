# `@aether3d/networking`

WebSocket transport abstraction, message channel, and snapshot interpolation for Aether3D:

- `NetworkTransport`, `WebSocketTransport`, and `createLoopbackTransports()`
- `NetworkChannel`: typed JSON/binary message framing and connection lifecycle.
- `StateReplicator`: buffered transform snapshot interpolation (`Vector3` + `Quaternion` slerp).
