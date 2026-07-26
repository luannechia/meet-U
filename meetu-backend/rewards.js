// authoritative reward catalog — id + cost only, since this is what the
// server trusts when deducting points. never trust a cost sent by the client.
// keep ids/costs in sync with the display copy in meetu-frontend/rewards.js
const REWARDS = [
  { id: 'grab10', cost: 1500 },
  { id: 'luckin_drink', cost: 2000 },
  { id: 'starbucks5', cost: 1000 },
  { id: 'spotify1mo', cost: 2000 },
  { id: 'chagee1off', cost: 700 },
];

module.exports = { REWARDS };
