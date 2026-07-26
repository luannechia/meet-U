// single source of truth for what the rewards page displays — add, remove, or
// reprice a reward here. keep ids/costs in sync with meetu-backend/rewards.js,
// since the backend is what actually enforces the cost when claiming
export const REWARDS = [
  { id: 'grab10', label: '$10 Grab voucher', cost: 1500 },
  { id: 'luckin_drink', label: 'Free drink at Luckin Coffee', cost: 2000 },
  { id: 'starbucks5', label: '$5 Starbucks voucher', cost: 1000 },
  { id: 'spotify1mo', label: 'Spotify 1-month subscription', cost: 2000 },
  { id: 'chagee1off', label: '$1 off a Chagee drink', cost: 700 },
];
