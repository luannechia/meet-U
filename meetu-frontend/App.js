import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, Alert, Modal, TextInput, Button } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MapView, { Marker, Circle } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import LoginScreen from './LoginScreen';
import ProfileSetupScreen from './ProfileSetupScreen';
import ProfileScreen from './ProfileScreen';
import MatchScreen from './MatchScreen';
import ChatsScreen from './ChatsScreen';
import ChatRoomScreen from './ChatRoomScreen';
import { BACKEND_URL as BASE_URL } from './config';
import { startChat } from './startChat';
import { supabase } from './supabase';

const BACKEND_URL = `${BASE_URL}/api/pins`;

// Fallback Mock Pins
const MOCK_PINS = [
  { id: 'mock1', latitude: 1.2966, longitude: 103.7764, title: "NUS UTown Study Group" },
  { id: 'mock2', latitude: 1.2945, longitude: 103.7730, title: "COM3 Coding Session" },
];

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MapScreen({ userId, navigation }) {
  const currentUserId = userId; // passed from MainTabs
  const [pins, setPins] = useState([]);
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [newPinTitle, setNewPinTitle] = useState('');
  const [selectedCoordinate, setSelectedCoordinate] = useState(null);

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

  const handleMapLongPress = (coordinate) => {
    setSelectedCoordinate(coordinate);
    setNewPinTitle('');
    setModalVisible(true);
  };

  // Called when user taps "Drop Pin" — saves the pin to the database
  const handleDropPin = async () => {
    if (!newPinTitle || newPinTitle.trim() === "") {
      Alert.alert("Error", "Pin title cannot be empty!");
      return;
    }

    setModalVisible(false);

    // Debug: log what we're sending so we can see if anything is null
    console.log("Dropping pin with:", {
      title: newPinTitle,
      latitude: selectedCoordinate?.latitude,
      longitude: selectedCoordinate?.longitude,
      userId: currentUserId,
    });

    try {
      const response = await axios.post(BACKEND_URL, {
        title: newPinTitle,
        latitude: selectedCoordinate.latitude,
        longitude: selectedCoordinate.longitude,
        userId: currentUserId,
      });

      // Add the newly saved pin to the map immediately (no refresh needed)
      setPins(prev => [...prev, response.data]);
      Alert.alert("Pin Dropped!", `"${newPinTitle}" has been saved.`);
    } catch (error) {
      console.error("Failed to save pin:", error);
      Alert.alert("Error", "Could not save pin. Is the backend running?");
    }
  };

  // Called when user taps a pin marker — if it's their pin, offer to delete it
  const handleMarkerPress = (pin) => {
  // Mock pins can't be interacted with
  if (pin.id.toString().startsWith('mock')) return;

  //offer to chat
  if (pin.userId !== currentUserId) {
    Alert.alert(pin.title, 'Want to chat with the person who dropped this pin?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Chat',
        onPress: () => startChat({
          currentUserId,
          otherUserId: pin.userId,
          pinId: pin.id.toString(),
          otherUserName: 'Pin Owner',
          navigation,
        }),
      },
    ]);
    return;
  }

  Alert.alert(
    "Your Pin",
    `"${pin.title}" — do you want to delete this pin?`,
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await axios.delete(`${BACKEND_URL}/${pin.id}`, {
              data: { userId: currentUserId },
            });
            setPins(prev => prev.filter(p => p.id !== pin.id));
            Alert.alert("Deleted", "Your pin has been removed.");
          } catch (error) {
            console.error("Failed to delete pin:", error);
            Alert.alert("Error", "Could not delete pin.");
          }
        },
      },
    ]
  );
};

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
            // Show a different colour for the current user's own pins
            description={pin.userId === currentUserId ? "Your pin — tap to delete" : "MeetU Event Location"}
            pinColor={pin.id.toString().startsWith('mock') ? 'orange' : pin.userId === currentUserId ? 'green' : 'red'}
            onCalloutPress={() => handleMarkerPress(pin)} // tap the callout bubble to delete
          />
        ))}
      </MapView>

      {/* Drop Pin Modal */}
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
                <Button title="Drop Pin" color="#007AFF" onPress={handleDropPin} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// Bottom tab navigator — shown after login
// Wraps MapScreen + placeholder screens into a persistent tab bar
function MainTabs({ route }) {
  const userId = route.params?.userId;
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#0066FF',
        tabBarInactiveTintColor: '#999',
        tabBarStyle: {
          backgroundColor: '#fff',
          borderTopColor: '#EEE',
          height: 60,
          paddingBottom: 8,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}
    >
      <Tab.Screen
        name="Map"
        options={{ tabBarLabel: 'Map' }}
      >
        {(props) => <MapScreen {...props} userId={userId} />}
      </Tab.Screen>
      <Tab.Screen
        name="Profile"
        options={{ tabBarLabel: 'Profile' }}
      >
        {() => <ProfileScreen userId={userId} />}
      </Tab.Screen>
      <Tab.Screen 
        name="Match" 
        options={{ tabBarLabel: 'Match' }}>
        {(props) => <MatchScreen {...props} userId={userId} />}
      </Tab.Screen>
      <Tab.Screen 
        name="Chats" 
        options={{ tabBarLabel: 'Chats' }}>
        {(props) => <ChatsScreen {...props} userId={userId} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

// Wraps LoginScreen to fit the navigator pattern
function LoginScreenWrapper({ navigation }) {
  const handleLoginSuccess = async (userId) => {
    // After login, check if this user has already set up their profile
    try {
      await axios.get(`${BACKEND_URL.replace('/api/pins', '')}/api/profile/${userId}`);
      // Profile exists — go to main app with tab bar
      navigation.replace('MainTabs', { userId });
    } catch (error) {
      if (error.response?.status === 404) {
        // No profile yet — send them to profile setup first
        navigation.replace('ProfileSetup', { userId });
      } else {
        // Some other error — still let them in to avoid blocking login
        navigation.replace('MainTabs', { userId });
      }
    }
  };
  return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
}

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Login" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Login" component={LoginScreenWrapper} />
        <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
        <Stack.Screen name="MainTabs" component={MainTabs} />
        <Stack.Screen
          name="ChatRoom"
          component={ChatRoomScreen}
          options={({ route }) => ({ title: route.params.otherUserName, headerShown: true })}
        />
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
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)'
  },
  modalContent: {
    width: 310,
    padding: 20,
    backgroundColor: 'white',
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    color: '#333'
  },
  inputField: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 6,
    padding: 10,
    marginBottom: 20,
    color: '#333'
  },
  buttonRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between'
  }
});
