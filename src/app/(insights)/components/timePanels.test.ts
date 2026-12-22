import { expect, test } from 'vitest';
import { getFittingWeeks } from './timePanels';

test('retention shows every week where there is room, and says goodbye to week 0 first', () => {
  expect(getFittingWeeks(4, 1000)).toEqual([0, 1, 2, 3]);
  expect(getFittingWeeks(12, 158 + 12 * 42)).toHaveLength(12);
  expect(getFittingWeeks(4, 158 + 3 * 42)).toEqual([1, 2, 3]);
  expect(getFittingWeeks(12, 328)).toEqual([1, 2, 3, 4]);
});

test('retention still has a column with no room at all, or with one week on record', () => {
  expect(getFittingWeeks(12, 100)).toEqual([1]);
  expect(getFittingWeeks(1, 100)).toEqual([0]);
  expect(getFittingWeeks(0, 1000)).toEqual([]);
});
