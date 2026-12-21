# Contributing

Contributions should preserve the package boundaries and strict TypeScript settings. Implementations must be functional and tested; do not mark unsupported rendering or game features as complete.

Before submitting changes:

1. Run `corepack pnpm install`.
2. Run `corepack pnpm typecheck`.
3. Run `corepack pnpm test`.
4. Run `corepack pnpm build`.

Add focused tests for behavior changed and update `DEVELOPMENT_STATUS.md` when milestone scope changes. Keep browser/GPU-specific code out of platform-neutral packages.

For renderer changes, run the browser example at its default WebGL2 route and, when applicable, the opt-in WebGPU route (`/?renderer=webgpu`). Record unsupported features and hardware-dependent checks explicitly; a successful typecheck is not evidence that a GPU pipeline rendered correctly.
