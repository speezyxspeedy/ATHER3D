# Engineering decisions

## Renderer boundary

- **Decision:** Keep backend-neutral scene/material inputs and put GPU objects behind renderer packages.
- **Reason:** The engine must support independently implemented WebGL2 and WebGPU backends without coupling scene code to browser GPU handles.
- **Consequence:** Each backend owns caches, validation, error reporting, and disposal; backend parity is measured through conformance tests rather than shared GPU implementation.

## WebGPU rollout

- **Decision:** Add WebGPU as an explicitly selectable backend first; keep `auto` on WebGL2 until meaningful parity and fallback behavior are verified.
- **Reason:** GPU device acquisition is asynchronous and the current WebGPU feature set is smaller than the WebGL2 renderer.
- **Consequence:** WebGPU initialization is awaitable and its initial unsupported features are reported rather than silently rendered incorrectly.

## Runtime dependencies

- **Decision:** Keep engine runtime packages dependency-free; development/type-only dependencies are allowed when required by platform APIs.
- **Reason:** Runtime portability and independently owned engine architecture are goals; third-party engine source must not be imported or wrapped.
- **Consequence:** `@webgpu/types` (BSD-3-Clause) is a renderer development-only declaration dependency; it adds no runtime code and is tracked separately from package runtime dependencies.

## Scene and ECS transforms

- **Decision:** Scene nodes are the canonical transform owner for renderable objects linked to ECS entities.
- **Reason:** Duplicated transform state would drift between rendering and gameplay.
- **Consequence:** ECS integrations reference scene nodes and must preserve their lifetime explicitly.

## Capability honesty

- **Decision:** Mark a feature complete only after implementation, API integration, tests, examples, documentation, and lifecycle/error paths are verified as applicable.
- **Reason:** A scaffold or one successful compilation does not establish a working engine feature.
- **Consequence:** Roadmap statuses distinguish verified support from partial, experimental, or planned work.
