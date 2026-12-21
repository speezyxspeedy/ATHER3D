import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AETHER_KNOWLEDGE_ENTRIES,
  AetherKnowledgeBase,
  defaultKnowledgeBase,
} from '../dist/index.js';

test('AetherKnowledgeBase covers all 14 AI skills and retrieves relevant modules and limitations', () => {
  assert.equal(AETHER_KNOWLEDGE_ENTRIES.length, 14);
  const kb = new AetherKnowledgeBase();
  assert.equal(kb.search('catmull-clark subdivision')[0].packageName, '@aether3d/modeling');
  assert.equal(kb.search('curvature orm baking')[0].packageName, '@aether3d/textures');
  assert.equal(kb.search('anime cel genshin')[0].skill, 'anime-rendering');

  const rec = defaultKnowledgeBase.recommendForGoal('build beveled car body with UV metrics and AO baking');
  assert.ok(rec.recommendedSkills.includes('automotive-engineering'));
  assert.ok(rec.recommendedSkills.includes('uv-engineering'));
  assert.ok(rec.suggestedSymbols.includes('evaluateVehicleRigQuality'));
});
