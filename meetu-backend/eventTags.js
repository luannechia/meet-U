// valid pin category ids must stay in sync with the id list in
// meetu-frontend/eventTags.js (that file also owns the label/colour for each
// id; this file only needs the ids, since the backend never renders UI)
const VALID_TAGS = ['studying', 'leisure', 'cafe', 'sports', 'social', 'other'];

const DEFAULT_TAG = 'social';

module.exports = { VALID_TAGS, DEFAULT_TAG };
