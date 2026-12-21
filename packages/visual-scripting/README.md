# `@aether3d/visual-scripting`

Node-based execution and data-flow graph runtime for Aether3D:

- `ScriptGraph`: registers nodes, connects execution and data pins, stores blackboard variables, executes event entry points (`trigger(eventName, context)`), guards against infinite loops, and serializes/deserializes graphs to JSON.
- Built-in nodes: `OnEvent`, `Branch`, `Sequence`, `SetVariable`, `GetVariable`, `Compare`, `MathAdd`, and custom node plugins.
