// The colour of a person goes by the place in the list, it is not stored. Pure, for the backend and for the page.

const PEOPLE = ['#7cc8f5', '#f79cc6', '#f7bd63', '#74d9ac', '#b9a5ff', '#ffa98a'];

export const colorOf = (place) => PEOPLE[Math.max(0, place) % PEOPLE.length];
