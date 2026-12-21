import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ShaderGraph,
  createStylizedWaterGraph,
  createAnimeToonGraph,
  createProceduralStoneGraph,
} from '../dist/index.js';

test('ShaderGraph compiles stylized water graph to both GLSL and WGSL', () => {
  const graph = createStylizedWaterGraph();
  const glsl = graph.compile('glsl');
  const wgsl = graph.compile('wgsl');

  assert.match(glsl.code, /voronoiEdge/);
  assert.match(glsl.code, /fragColor = vec4/);
  assert.match(wgsl.code, /fn voronoiEdge/);
  assert.match(wgsl.code, /@fragment/);
});

test('ShaderGraph serializes, deserializes, and rejects cycles', () => {
  const anime = createAnimeToonGraph();
  const roundtrip = ShaderGraph.fromJSON(anime.toJSON());
  assert.equal(roundtrip.compile('glsl').nodeCount, anime.getNodes().length);

  const stone = createProceduralStoneGraph();
  assert.ok(stone.compile('wgsl').requiredChunks.includes('noise_value_fbm'));

  const cyclic = new ShaderGraph()
    .addNode({ id: 'a', kind: 'add' })
    .addNode({ id: 'b', kind: 'mul' })
    .addNode({ id: 'out', kind: 'surface_output' })
    .connect('a', 'out', 'b', 'a')
    .connect('b', 'out', 'a', 'a');
  assert.throws(() => cyclic.validate(), /cycle/);
});
