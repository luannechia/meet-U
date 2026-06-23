import React from 'react';
import { View, Text, StyleSheet } from 'react-native';


// placeholder screen, will implement more once the matching feature has been implemented and the user logic has been fully implemented
export default function MatchScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Match</Text>
      <Text style={styles.sub}>Coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7FA' },
  text: { fontSize: 28, fontWeight: 'bold', color: '#1A1A2E' },
  sub: { fontSize: 14, color: '#999', marginTop: 8 },
});
