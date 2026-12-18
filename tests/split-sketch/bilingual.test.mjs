import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadSketchTargets, normalizeSketchAnswer } from '../../dist/server/games/split-sketch/server/sketch-content.js';

test('all nineteen targets have complete authoring translations and unique normalized answers', async () => {
  const targets = loadSketchTargets();
  assert.deepEqual(Object.fromEntries(targets.map(target => [target.name, target.nameLt])), {
    Camel: 'Kupranugaris', Cow: 'Karvė', Crocodile: 'Krokodilas', Deer: 'Elnias', Dog: 'Šuo',
    Donkey: 'Asilas', Elephant: 'Dramblys', Fox: 'Lapė', Giraffe: 'Žirafa', Goat: 'Ožka',
    Hippopotamus: 'Begemotas', Horse: 'Arklys', Kangaroo: 'Kengūra', Llama: 'Lama',
    'Monitor lizard': 'Varanas', Rabbit: 'Triušis', Rhinoceros: 'Raganosis', Sheep: 'Avis', Wolf: 'Vilkas',
  });
  const owners = new Map();
  for (const target of targets) {
    const id = target.name.toLowerCase().replaceAll(' ', '-');
    const file = new URL(`../../dist/server/games/split-sketch/server/content/${id}.json`, import.meta.url);
    const metadata = JSON.parse(await readFile(file, 'utf8'));
    for (const part of metadata.parts) {
      assert.ok(part.label.trim() && part.labelLt.trim() && part.instruction.trim() && part.instructionLt.trim());
    }
    assert.equal(new Set(metadata.parts.map(part => part.label)).size, metadata.parts.length);
    for (const answer of [metadata.name, metadata.nameLt, ...metadata.acceptedAnswers, ...(metadata.acceptedAnswersLt ?? [])]) {
      const key = normalizeSketchAnswer(answer);
      assert.ok(key && target.answers.has(key));
      assert.ok(!owners.has(key) || owners.get(key) === id, `${key} also matches ${owners.get(key)}`);
      owners.set(key, id);
      assert.equal(normalizeSketchAnswer(answer.normalize('NFD').toUpperCase().replaceAll(' ', ' \t  ')), key);
    }
  }
});

test('accepts exact English and Lithuanian aliases, without accepting broad or distinct animals', () => {
  const targets = new Map(loadSketchTargets().map(target => [target.name, target.answers]));
  const matches = (name, answer) => targets.get(name).has(normalizeSketchAnswer(answer));
  for (const [name, answer] of [
    ['Giraffe', ' \t ZiRaFa '], ['Fox', 'lape\u0307'], ['Fox', '  RuDoJi  \t LAPE  '],
    ['Dog', 'Suo'], ['Elephant', 'dramblys'], ['Hippopotamus', 'hipopotamas'], ['Goat', 'ozys'],
    ['Rhinoceros', 'RHINO'], ['Monitor lizard', ' monitor   lizard '], ['Camel', 'dromedary camel'],
  ]) assert.ok(matches(name, answer), `${name}: ${answer}`);
  for (const [name, answer] of [
    ['Giraffe', 'zirafo'], ['Rabbit', 'kiškis'], ['Deer', 'briedis'], ['Llama', 'alpaka'],
    ['Goat', 'avis'], ['Crocodile', 'aligatorius'], ['Monitor lizard', 'driežas'], ['Fox', 'lap'],
  ]) assert.equal(matches(name, answer), false, `${name}: ${answer}`);
});
