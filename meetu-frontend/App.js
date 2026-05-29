import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Alert, Modal, TextInput, Button } from 'react-native';
import MapView, { Marker, Circle } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import LoginScreen from './LoginScreen';
import { supabase } from './supabase'; 

const BACKEND_URL = 'http://192.168.0.3:5050/api/pins'; // Checked your network port route

// Fallback Mock Pins
const MOCK_PINS = [
  { id: 'mock1', latitude: 1.2966, longitude: 103.7764, title: "NUS UTown Study Group" },
  { id: 'mock2', latitude: 1.2945, longitude: 103.7730, title: "COM3 Coding Session" },
];

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [pins, setPins] = useState([]);
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(true);

  // States for Cross-Platform Pin Modal Window
  const [modalVisible, setModalVisible] = useState(false);
  const [newPinTitle, setNewPinTitle] = useState('');
  const [selectedCoordinate, setSelectedCoordinate] = useState(null);

  // Unified Stream Listener for Real-time Auth Handshake sync
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChanged((event, session) => {
      if (session) {
        setIsLoggedIn(true);
      } else {
        setIsLoggedIn(false);
        setLoading(true); // Reset state loader on drop out
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Separate Effect loop focused strictly on assets gathering once user status confirmed
  useEffect(() => {
    if (!isLoggedIn) return;

    (async () => {
      try {
        // GPS Tracking Permissions
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission Denied', 'MeetU needs location access to show nearby events.');
        } else {
          let location = await Location.getCurrentPositionAsync({});
          setUserLocation(location.coords);
        }

        // Pull active token
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;

        // Fetch pins from backend with authorization header
        const response = await axios.get(BACKEND_URL, {
          headers: {
            Authorization: `Bearer ${token}` 
          }
        });
        setPins(response.data.length > 0 ? response.data : MOCK_PINS);
      } catch (error) {
        console.log("Backend not active yet. Defaulting to local M1 Mock Pins.");
        setPins(MOCK_PINS); 
      } finally {
        setLoading(false);
      }
    })();
  }, [isLoggedIn]);

  // For long pressing on the map canvas
  const handleMapLongPress = (coordinate) => {
    setSelectedCoordinate(coordinate);
    setNewPinTitle(''); 
    setModalVisible(true); 
  };

  // CLEANED: Ghost code duplicate loop completely pruned out
  const handleAddPin = async (pinData) => {
    try {
      const { data, error } = await supabase.auth.getSession();
      
      let session = data?.session;
      // Background recovery block if network token dropped segment stream
      if (!session && !error) {
        const { data: refreshData } = await supabase.auth.refreshSession();
        session = refreshData?.session;
      }
    
      if (!session) {
        Alert.alert("Session Expired", "Please close, restart the app and log in again.");
        return;
      }

      const token = session.access_token;

      const response = await axios.post(BACKEND_URL, {
        title: pinData.title,
        latitude: pinData.latitude,
        longitude: pinData.longitude,
        description: pinData.description
      }, {
        headers: {
          Authorization: `Bearer ${token}` 
        }
      });

      setPins((prevPins) => [...prevPins, response.data]);
      Alert.alert("Success", "MeetU Pin dropped on the map!");

    } catch (error) {
      console.error("Error saving pin to backend:", error);
      Alert.alert("Error", "Could not save your pin to the server.");
    }
  };

  if (!isLoggedIn) {
    return <LoginScreen onLoginSuccess={() => setIsLoggedIn(true)} />;
  }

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
        onLongPress={(e) => handleMapLongPress(e.nativeEvent.coordinate)} 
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
            pinColor={String(pin.id).startsWith('mock') ? 'orange' : 'red'}
          />
        ))}
      </MapView>

      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>New MeetU Spot</Text>
            
            <TextInput
              style={styles.inputField}
              placeholder="Enter a title for this meetup pin..."
              value={newPinTitle}
              onChangeText={setNewPinTitle}
              placeholderTextColor="#999"
            />

            <View style={styles.buttonRow}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Button title="Cancel" color="#FF3B30" onPress={() => setModalVisible(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Drop Pin" color="#007AFF" onPress={() => {
                  if (!newPinTitle || newPinTitle.trim() === "") {
                    Alert.alert("Error", "Pin title cannot be empty!");
                    return;
                  }
                  
                  setModalVisible(false); 
                  
                  handleAddPin({
                    title: newPinTitle,
                    latitude: selectedCoordinate.latitude,
                    longitude: selectedCoordinate.longitude,
                    description: "Dropped via long-press on map screen."
                  });
                }} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { width: '100%', height: '100%' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7FA' },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalContent: { width: 310, padding: 20, backgroundColor: 'white', borderRadius: 12, alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 15, color: '#333' },
  inputField: { width: '100%', borderWidth: 1, borderColor: '#DDD', borderRadius: 6, padding: 10, marginBottom: 20, color: '#333' },
  buttonRow: { flexDirection: 'row', width: '100%', justifyContent: 'space-between' }
});