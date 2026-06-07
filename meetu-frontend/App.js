import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Alert } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MapView, { Marker, Circle } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import LoginScreen from './LoginScreen';
import LandingScreen from './LandingScreen';

const BACKEND_URL = 'http://192.168.0.11:5050/api/pins'; // change to your local IP address and port where the backend is running

// Fallback Mock Pins
const MOCK_PINS = [
  { id: 'mock1', latitude: 1.2966, longitude: 103.7764, title: "NUS UTown Study Group" },
  { id: 'mock2', latitude: 1.2945, longitude: 103.7730, title: "COM3 Coding Session" },
];

const Stack = createNativeStackNavigator();

function MapScreen() {
  const [pins, setPins] = useState([]);
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'MeetU needs location access to show nearby events.');
      } else {
        let location = await Location.getCurrentPositionAsync({});
        setUserLocation(location.coords);
      }

      try {
        const response = await axios.get(BACKEND_URL);
        setPins(response.data.length > 0 ? response.data : MOCK_PINS);
      } catch (error) {
        console.log("Backend not active yet. Defaulting to local M1 Mock Pins.");
        setPins(MOCK_PINS);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0066FF" />
        <Text style={{ marginTop: 10, fontWeight: '600' }}>Loading MeetU Map Assets...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        initialRegion={{
          latitude: userLocation ? userLocation.latitude : 1.2966,
          longitude: userLocation ? userLocation.longitude : 103.7764,
          latitudeDelta: 0.015,
          longitudeDelta: 0.015,
        }}
        showsUserLocation={true}
        followsUserLocation={true}
      >
        {userLocation && (
          <Circle
            center={{ latitude: userLocation.latitude, longitude: userLocation.longitude }}
            radius={200}
            strokeColor="rgba(0, 102, 255, 0.4)"
            fillColor="rgba(0, 102, 255, 0.1)"
          />
        )}
        {pins.map(pin => (
          <Marker
            key={pin.id}
            coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
            title={pin.title}
            description="MeetU Event Location"
            pinColor={pin.id.startsWith('mock') ? 'orange' : 'red'}
          />
        ))}
      </MapView>
    </View>
  );
}

// Wraps LoginScreen to fit the navigator pattern
function LoginScreenWrapper({ navigation }) {
  return <LoginScreen onLoginSuccess={() => navigation.replace('Landing')} />;
}

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Login" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Login" component={LoginScreenWrapper} />
        <Stack.Screen name="Landing" component={LandingScreen} />
        <Stack.Screen name="Map" component={MapScreen} />
      </Stack.Navigator>
    </NavigationContainer>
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
    backgroundColor: '#F5F7FA',
  },
});
