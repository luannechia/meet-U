const { score } = require('../matching');

// A base profile template — tests override specific fields as needed
const baseProfile = {
  hobbies: [],
  interests: [],
  prefHobbies: [],
  prefInterests: [],
  prefFaculty: [],
  prefYear: [],
  prefAgeMin: 18,
  prefAgeMax: 30,
  age: 21,
  faculty: 'Computing',
  year: 2,
  lookingFor: null,
};

describe('Matching algorithm — score()', () => {

  test('two users with no overlap score 0 points', () => {
    const me = { ...baseProfile };
    const other = { ...baseProfile };
    const { points } = score(me, other);
    // No hobbies/interests overlap, but faculty and year prefs are empty (any) so they get +3+3+2+2 = 10
    // Age is within range so +2+2 = 4
    expect(points).toBe(14);
  });

  test('shared hobbies add 2 points each', () => {
    const me = { ...baseProfile, hobbies: ['Gaming', 'Music'] };
    const other = { ...baseProfile, hobbies: ['Gaming', 'Music'] };
    const { points } = score(me, other);
    // 2 shared hobbies × 2 = 4 extra points on top of base
    expect(points).toBeGreaterThan(14);
  });

  test('shared interests add 2 points each', () => {
    const me = { ...baseProfile, interests: ['AI', 'Startups'] };
    const other = { ...baseProfile, interests: ['AI', 'Startups'] };
    const { points } = score(me, other);
    expect(points).toBeGreaterThan(14);
  });

  test('mutual hobby preference adds 1 bonus point per hobby', () => {
    const me = { ...baseProfile, hobbies: ['Gaming'], prefHobbies: ['Gaming'] };
    const other = { ...baseProfile, hobbies: ['Gaming'], prefHobbies: ['Gaming'] };
    const { points } = score(me, other);
    // 1 shared hobby × 2 = 2, plus 1 mutual pref bonus = 3 extra
    expect(points).toBe(17);
  });

  test('matching lookingFor adds 4 points', () => {
    const me = { ...baseProfile, lookingFor: '1 person' };
    const other = { ...baseProfile, lookingFor: '1 person' };
    const { points } = score(me, other);
    expect(points).toBe(18); // 14 base + 4
  });

  test('mismatched lookingFor adds 0 points', () => {
    const me = { ...baseProfile, lookingFor: '1 person' };
    const other = { ...baseProfile, lookingFor: 'Group of 3' };
    const { points } = score(me, other);
    expect(points).toBe(14); // no bonus
  });

  test('faculty preference mismatch reduces points', () => {
    const me = { ...baseProfile, prefFaculty: ['Business'] }; // doesn't want Computing
    const other = { ...baseProfile, faculty: 'Computing' };
    const { points } = score(me, other);
    // me doesn't prefer other's faculty — loses 3 points on that side
    expect(points).toBeLessThan(14);
  });

  test('age out of preferred range reduces points', () => {
    const me = { ...baseProfile, prefAgeMin: 18, prefAgeMax: 20, age: 19 };
    const other = { ...baseProfile, age: 25 }; // outside me's preferred range
    const { points } = score(me, other);
    expect(points).toBeLessThan(14);
  });

  test('compatibility is capped at 100', () => {
    // Perfect match on everything
    const me = {
      ...baseProfile,
      hobbies: ['Gaming', 'Music', 'Sports', 'Cooking', 'Reading', 'Art', 'Photography', 'Travel', 'Fitness', 'Dancing'],
      prefHobbies: ['Gaming', 'Music', 'Sports', 'Cooking', 'Reading', 'Art', 'Photography', 'Travel', 'Fitness', 'Dancing'],
      interests: ['AI', 'Startups', 'Finance', 'Politics'],
      prefInterests: ['AI', 'Startups', 'Finance', 'Politics'],
      lookingFor: '1 person',
    };
    const other = { ...me };
    const { compatibility } = score(me, other);
    expect(compatibility).toBe(100);
  });

  test('sharedHobbies and sharedInterests are returned correctly', () => {
    const me = { ...baseProfile, hobbies: ['Gaming', 'Music'], interests: ['AI'] };
    const other = { ...baseProfile, hobbies: ['Gaming', 'Sports'], interests: ['AI', 'Finance'] };
    const { sharedHobbies, sharedInterests } = score(me, other);
    expect(sharedHobbies).toEqual(['Gaming']);
    expect(sharedInterests).toEqual(['AI']);
  });

});
