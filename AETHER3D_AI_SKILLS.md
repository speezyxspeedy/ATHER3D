# AETHER3D AI ENGINEERING SKILLS & KNOWLEDGE SYSTEM

Aether3D exposes a built-in zero-dependency knowledge retrieval API in `@aether3d/core` (`AetherKnowledgeBase`, `defaultKnowledgeBase`, `AETHER_KNOWLEDGE_ENTRIES`) covering **14 engineering skills**:

1. `hard-surface-modeling` -> [hard-surface-modeling.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/hard-surface-modeling.md)
2. `organic-modeling` -> [organic-modeling.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/organic-modeling.md)
3. `automotive-engineering` -> [automotive-engineering.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/automotive-engineering.md)
4. `character-modeling` -> [character-modeling.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/character-modeling.md)
5. `environment-creation` -> [environment-creation.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/environment-creation.md)
6. `uv-engineering` -> [uv-engineering.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/uv-engineering.md)
7. `pbr-texturing` -> [pbr-texturing.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/pbr-texturing.md)
8. `procedural-texturing` -> [procedural-texturing.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/procedural-texturing.md)
9. `shader-development` -> [shader-development.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/shader-development.md)
10. `realistic-rendering` -> [realistic-rendering.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/realistic-rendering.md)
11. `anime-rendering` -> [anime-rendering.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/anime-rendering.md)
12. `vfx-development` -> [vfx-development.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/vfx-development.md)
13. `asset-optimization` -> [asset-optimization.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/asset-optimization.md)
14. `visual-quality-auditing` -> [visual-quality-auditing.md](file:///C:/Users/speedy/Desktop/llibrary/docs/skills/visual-quality-auditing.md)

## Usage by Agents
```ts
import { defaultKnowledgeBase } from '@aether3d/engine';
const plan = defaultKnowledgeBase.recommendForGoal('build beveled automotive wheel and bake curvature wear');
```
