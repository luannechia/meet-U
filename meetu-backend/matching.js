// Scoring logic extracted so it can be imported and unit tested independently

function score(me, other) {
  let points = 0;

  const sharedHobbies = me.hobbies.filter(h => other.hobbies.includes(h));
  points += sharedHobbies.length * 2;
  const mutualHobbyPref = sharedHobbies.filter(h => me.prefHobbies.includes(h) && other.prefHobbies.includes(h));
  points += mutualHobbyPref.length;

  const sharedInterests = me.interests.filter(i => other.interests.includes(i));
  points += sharedInterests.length * 2;
  const mutualInterestPref = sharedInterests.filter(i => me.prefInterests.includes(i) && other.prefInterests.includes(i));
  points += mutualInterestPref.length;

  if (me.prefFaculty.length === 0 || me.prefFaculty.includes(other.faculty)) points += 3;
  if (other.prefFaculty.length === 0 || other.prefFaculty.includes(me.faculty)) points += 3;

  if (me.prefYear.length === 0 || me.prefYear.includes(other.year)) points += 2;
  if (other.prefYear.length === 0 || other.prefYear.includes(me.year)) points += 2;

  if (other.age >= me.prefAgeMin && other.age <= me.prefAgeMax) points += 2;
  if (me.age >= other.prefAgeMin && me.age <= other.prefAgeMax) points += 2;

  if (me.lookingFor && other.lookingFor && me.lookingFor === other.lookingFor) points += 4;

  const compatibility = Math.min(Math.round((points / 34) * 100), 100);
  return { points, compatibility, sharedHobbies, sharedInterests };
}

module.exports = { score };
