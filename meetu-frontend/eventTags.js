// the one place that defines pin categories
// "color" is the saturated text/border colour, "bg" is the
//  fill behind it (used for the picker chips, detail pill, and map dot).
// keep the ids in sync with VALID_TAGS in meetu-backend/eventTags.js
export const EVENT_TAGS = [
  { id: 'studying', label: 'Studying', color: '#3B6FD6', bg: '#E7EEFC' },
  { id: 'leisure', label: 'Leisure', color: '#0F8A6C', bg: '#E3F5EF' },
  { id: 'cafe', label: 'Cafe & food', color: '#C17A1F', bg: '#FBEEDC' },
  { id: 'sports', label: 'Sports', color: '#D6603B', bg: '#FBE4DC' },
  { id: 'social', label: 'Social', color: '#9451C4', bg: '#F1E7FA' },
  { id: 'other', label: 'Other', color: '#6B6B6B', bg: '#EFEFEF' },
];

// falls back to this if a pin's tag id doesn't match anything above
// (e.g. an old pin whose tag was later removed from the list)
export const DEFAULT_TAG = EVENT_TAGS[EVENT_TAGS.length - 1];

export const getTagInfo = (tagId) => EVENT_TAGS.find(t => t.id === tagId) || DEFAULT_TAG;
