import assert from 'node:assert/strict';
import test from 'node:test';
import { headingTrails } from '../src/heading-trail.ts';

const heading = (level, title) => ({ level, title });

test('heading trail follows hierarchy, resets at chapters, and omits levels below the setting', () => {
  const headings = [
    heading(1, 'A'), heading(2, 'a'), heading(3, 'ignored'), heading(2, 'b'),
    heading(1, 'B'), heading(2, 'c'),
  ];
  assert.deepEqual(headingTrails(headings, 2), [
    { parents: '', current: 'A' }, { parents: 'A', current: 'a' },
    { parents: 'A', current: 'b' }, { parents: '', current: 'B' }, { parents: 'B', current: 'c' },
  ]);
  assert.deepEqual(headingTrails(headings, 1).map((trail) => trail.current), ['A', 'B']);
});

test('heading trail handles skipped levels and ignores blank headings', () => {
  assert.deepEqual(headingTrails([heading(2, 'Start'), heading(4, 'Deep'), heading(5, ''), heading(6, 'Leaf'), heading(3, 'Sibling')], 6), [
    { parents: '', current: 'Start' }, { parents: 'Start', current: 'Deep' },
    { parents: 'Start › Deep', current: 'Leaf' }, { parents: 'Start', current: 'Sibling' },
  ]);
});
