import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, ActivityIndicator } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import axios from 'axios';

// ⚠️ CRUCIAL FOR MOBILE CONNECTIVITY ⚠️
// Change "10.0.2.2" to your computer's actual Wi-Fi IP address (e.g., 192.168.1.X)
// if you are scanning the QR code with your physical phone via Expo Go!
const BACKEND_URL = 'http://192.168.0.9:5000/api/pins'; 

export default function App() {
  const [pins, setPins] = useState([]);
  const [loading, setLoading] = useState(true);

  // Fetch data from your backend server kitchen when the app opens
  useEffect(() => {
    axios.get(BACKEND_URL)
      .then(response => {
        setPins(response.data);
        setLoading(false);
      })
      .catch(error => {
        console.error("Error fetching map pins:", error);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0000ff" />
        <Text style={{ marginTop: 10 }}>Loading MeetU Map Assets...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        // Centers the map camera right over NUS Kent Ridge
        initialRegion={{
          latitude: 1.2966,
          longitude: 103.7764,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }}
      >
        {/* Loop through your backend data array and drop pins dynamically */}
        {pins.map(pin => (
          <Marker
            key={pin.id}
            coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
            title={pin.title}
            description="MeetU Event Location"
          />
        ))}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    width: '100%',
    height: '100%',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  }
});