import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

// placeholder, implement this once user logic fully set up
export default function ProfileScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Profile</Text>
      <Text style={styles.sub}>Coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7FA' },
  text: { fontSize: 28, fontWeight: 'bold', color: '#1A1A2E' },
  sub: { fontSize: 14, color: '#999', marginTop: 8 },
});
