import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

// small pill showing the user's points total — shared between ProfileScreen
// and RewardsScreen so the two stay visually consistent
export default function PointsBadge({ points }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.text}>{points ?? 0} points</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'center',
    backgroundColor: '#E7EEFC',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  text: { fontSize: 14, fontWeight: '700', color: '#0066FF' },
});
