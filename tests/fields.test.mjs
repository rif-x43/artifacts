import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldsOf, MEMBER_FIELDS, upgrade } from '../shared/fields.js';

const split = (semester) => upgrade({ team: {}, members: [{ name: 'Fake', semester }] }).members[0];

test('a combined year and semester is split only when that is clear', () => {
  for (const [text, year, semester] of [
    ['3rd year, 5th', '3rd year', '5th'], ['3/2', '3', '2'], ['3-2', '3', '2'], ['3rd / 5th semester', '3rd', '5th semester'],
    ['5th semester, 3rd year', '3rd year', '5th semester'], ['2nd year', '2nd year', undefined], ['5th', undefined, '5th'],
    ['3rd year 5th semester', undefined, '3rd year 5th semester'], ['2023-24', undefined, '2023-24'],
  ]) assert.deepEqual({ ...split(text) }, { name: 'Fake', ...(year && { year }), ...(semester && { semester }) }, text);
  assert.deepEqual(split(undefined), { name: 'Fake' });
});

test('a saved field list gets the two fields in the same place, once', () => {
  const old = { team: {}, members: [{ semester: '3/2', x1: 'kept' }], fields: { team: [], member: [['name', 'Full name'], ['semester', 'Year/semester'], ['x1', 'Blood group']] } };
  const now = upgrade(old);
  assert.deepEqual(fieldsOf(now).member.map((f) => f[1]), ['Full name', 'Year', 'Semester', 'Blood group']);
  assert.deepEqual(now.members, [{ x1: 'kept', year: '3', semester: '2' }]);
  assert.equal(upgrade(now), now);
});

test('teams that dropped the field or made their own are left alone', () => {
  for (const member of [[['name', 'Full name']], [['semester', 'Year/semester'], ['x1', 'Year']]]) {
    const data = { team: {}, members: [{ semester: '3/2' }], fields: { team: [], member } };
    assert.equal(upgrade(data), data);
  }
  assert.ok(MEMBER_FIELDS.some((f) => f[1] === 'Year') && MEMBER_FIELDS.some((f) => f[1] === 'Semester'));
});
