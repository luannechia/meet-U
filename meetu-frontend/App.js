import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, View, Text, ActivityIndicator, Alert,
  Modal, TextInput, TouchableOpacity, Switch, ScrollView,
  Keyboard, TouchableWithoutFeedback,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import ClusteredMapView from 'react-native-map-clustering';
import { Marker, Circle, Callout } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import DateTimePicker from '@react-native-community/datetimepicker';
import LoginScreen from './LoginScreen';
import ProfileSetupScreen from './ProfileSetupScreen';
import ProfileScreen from './ProfileScreen';
import RewardsScreen from './RewardsScreen';
import MatchScreen from './MatchScreen';
import ChatsScreen from './ChatsScreen';
import ChatRoomScreen from './ChatRoomScreen';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BACKEND_URL as BASE_URL } from './config';
import { startChat } from './startChat';
import { EVENT_TAGS, getTagInfo } from './eventTags';
import { authHeaders } from './authHeaders';
import { useUnreadCount } from './useUnreadCount';

// links to backend api
const BACKEND_URL = `${BASE_URL}/api/pins`;

// counts down to when the event starts, so anyone looking at a pin can see
// how soon it's happening; returns null once it's already started
const formatStartCountdown = (eventTimeIso, nowMs) => {
  if (!eventTimeIso) return null;
  const msUntil = new Date(eventTimeIso).getTime() - nowMs;
  if (msUntil <= 0) return null;
  const totalMinutes = Math.floor(msUntil / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `Starts in ${days}d ${hours}h`;
  if (hours > 0) return `Starts in ${hours}h ${minutes}m`;
  return `Starts in ${minutes}m`;
};

// matches "1.2966, 103.7764" style raw coordinate input so it can skip converting the text into coordinates
const COORDINATE_PATTERN = /^(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)$/;

// preset distance choices for the radius filter, in km
const RADIUS_OPTIONS = [1, 3, 5, 10];

// straight-line distance in km between two lat/lng points, used to filter
// pins by how far they are from the user
const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const MOCK_PINS = [
  { id: 'mock1', latitude: 1.2966, longitude: 103.7764, title: "NUS UTown Study Group", description: null, maxPax: 4, isPrivate: false, attendees: [], pendingRequests: [] },
  { id: 'mock2', latitude: 1.2945, longitude: 103.7730, title: "COM3 Coding Session", description: null, maxPax: 3, isPrivate: false, attendees: [], pendingRequests: [] },
];

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MapScreen({ userId, navigation }) {
  const currentUserId = userId;
  const [pins, setPins] = useState([]);
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const mapRef = useRef(null);

  // create pin modal state
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [selectedCoordinate, setSelectedCoordinate] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newMaxPax, setNewMaxPax] = useState('');
  const [newIsPrivate, setNewIsPrivate] = useState(false);
  const [newTag, setNewTag] = useState(EVENT_TAGS[0].id);
  const [newEventTime, setNewEventTime] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);

  // location search modal state (alternative to long-pressing the map)
  const [searchModalVisible, setSearchModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  // filter modal state: empty tag list means no category restriction,
  // null radius means no distance limit
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [filterTags, setFilterTags] = useState([]);
  const [filterRadiusKm, setFilterRadiusKm] = useState(null);

  // pin detail modal state
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [selectedPin, setSelectedPin] = useState(null);

  // ticks once a minute so the "expires in Xh Ym" countdown stays live while the app is open
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);

  // catches errors if the backend isn't reachable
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
        const response = await axios.get(BACKEND_URL, { headers: await authHeaders() });
        setPins(response.data.length > 0 ? response.data : MOCK_PINS);
      } catch (error) {
        console.log("Backend not active yet. Defaulting to local M1 Mock Pins.");
        setPins(MOCK_PINS);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const resetCreateForm = (coordinate) => {
    setSelectedCoordinate(coordinate);
    setNewTitle('');
    setNewDescription('');
    setNewMaxPax('');
    setNewIsPrivate(false);
    setNewTag(EVENT_TAGS[0].id);
    setNewEventTime(new Date());
    setCreateModalVisible(true);
  };

  const handleMapLongPress = (coordinate) => {
    resetCreateForm(coordinate);
  };

  // resolves the search box text (place name, postal code, or "lat, lng") into
  // a coordinate, then opens the same create-pin flow as a long-press would
  const handleSearchLocation = async () => {
    const query = searchQuery.trim();
    if (!query) {
      Alert.alert("Error", "Please enter a location, postal code, or coordinates.");
      return;
    }

    setIsSearching(true);
    try {
      const coordMatch = query.match(COORDINATE_PATTERN);
      let coordinate;

      if (coordMatch) {
        coordinate = {
          latitude: parseFloat(coordMatch[1]),
          longitude: parseFloat(coordMatch[3]),
        };
      } else {
        // geocodeAsync also resolves postal codes and place names (e.g. "138632", "NUS UTown")
        const results = await Location.geocodeAsync(query);
        if (!results || results.length === 0) {
          Alert.alert("Not Found", "Couldn't find that location. Try a more specific address or postal code.");
          setIsSearching(false);
          return;
        }
        coordinate = { latitude: results[0].latitude, longitude: results[0].longitude };
      }

      setSearchModalVisible(false);
      setSearchQuery('');

      mapRef.current?.animateToRegion({
        ...coordinate,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }, 500);

      resetCreateForm(coordinate);
    } catch (error) {
      console.error("Geocoding failed:", error);
      Alert.alert("Error", "Something went wrong searching for that location.");
    } finally {
      setIsSearching(false);
    }
  };

  // drop pin logic
  const handleDropPin = async () => {
    if (!newTitle.trim()) {
      Alert.alert("Error", "Event name cannot be empty.");
      return;
    }
    const pax = parseInt(newMaxPax);
    if (!pax || pax < 1) {
      Alert.alert("Error", "Please enter a valid number of spots.");
      return;
    }
    if (newEventTime < new Date()) {
      Alert.alert("Error", "Event time can't be in the past.");
      return;
    }

    Keyboard.dismiss();
    setCreateModalVisible(false);

    try {
      const response = await axios.post(BACKEND_URL, {
        title: newTitle.trim(),
        latitude: selectedCoordinate.latitude,
        longitude: selectedCoordinate.longitude,
        description: newDescription.trim() || null,
        maxPax: pax,
        isPrivate: newIsPrivate,
        tag: newTag,
        eventTime: newEventTime.toISOString(),
      }, { headers: await authHeaders() });
      setPins(prev => [...prev, response.data]);
    } catch (error) {
      console.error("Failed to save pin:", error);
      const msg = error.response?.data?.error || "Could not save pin. Is the backend running?";
      Alert.alert("Error", msg);
    }
  };

  const handleMarkerPress = (pin) => {
    if (pin.id.toString().startsWith('mock')) return;
    setSelectedPin(pin);
    setDetailModalVisible(true);
  };

  const handleJoin = async () => {
    if (!selectedPin) return;
    try {
      const response = await axios.post(`${BACKEND_URL}/${selectedPin.id}/join`, {}, {
        headers: await authHeaders(),
      });
      const { status, event } = response.data;
      // Update pin in local state
      setPins(prev => prev.map(p => p.id === event.id ? event : p));
      setSelectedPin(event);
      if (status === 'pending') {
        Alert.alert("Request Sent", "Your request to join has been sent to the host.");
      } else {
        Alert.alert("Joined!", `You've joined "${event.title}".`);
      }
    } catch (error) {
      const msg = error.response?.data?.error || "Could not join event.";
      Alert.alert("Error", msg);
    }
  };

  const handleDeletePin = async () => {
    if (!selectedPin) return;
    setDetailModalVisible(false);
    try {
      await axios.delete(`${BACKEND_URL}/${selectedPin.id}`, {
        headers: await authHeaders(),
      });
      setPins(prev => prev.filter(p => p.id !== selectedPin.id));
      Alert.alert("Deleted", "Your pin has been removed.");
    } catch (error) {
      console.error("Failed to delete pin:", error);
      Alert.alert("Error", "Could not delete pin.");
    }
  };

  // these are used for owner can delete pin logic as well as join logic for events
  // (isHost/hasJoined/hasPending/spotsLeft are figured out by the backend, since the raw
  // attendees/pendingRequests lists are only sent back to the pin's host)
  const isOwner = selectedPin?.isHost ?? false;
  const hasJoined = selectedPin?.hasJoined ?? false;
  const hasPending = selectedPin?.hasPending ?? false;
  const spotsLeft = selectedPin?.spotsLeft ?? 0;

  // pins actually rendered on the map, narrowed down by the category and
  // distance filters; mock/demo pins always show regardless of filter
  const visiblePins = pins.filter(pin => {
    if (pin.id.toString().startsWith('mock')) return true;
    if (filterTags.length > 0 && !filterTags.includes(pin.tag)) return false;
    if (filterRadiusKm != null && userLocation) {
      const distanceKm = haversineKm(userLocation.latitude, userLocation.longitude, pin.latitude, pin.longitude);
      if (distanceKm > filterRadiusKm) return false;
    }
    return true;
  });
  const filtersActive = filterTags.length > 0 || filterRadiusKm != null;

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
      <ClusteredMapView
        ref={mapRef}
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
        radius={40}
        extent={512}
        nodeSize={64}
        minPoints={2}
        renderCluster={(cluster) => {
          const { id, geometry, properties } = cluster;
          return (
            <Marker
              key={`cluster-${id}`}
              coordinate={{ latitude: geometry.coordinates[1], longitude: geometry.coordinates[0] }}
            >
              <View style={styles.clusterBubble}>
                <Text style={styles.clusterBubbleText}>{properties.point_count}</Text>
              </View>
            </Marker>
          );
        }}
      >
        {userLocation && (
          <Circle
            center={{ latitude: userLocation.latitude, longitude: userLocation.longitude }}
            radius={200}
            strokeColor="rgba(0, 102, 255, 0.4)"
            fillColor="rgba(0, 102, 255, 0.1)"
          />
        )}
        {visiblePins.map(pin => {
          // mock pins have no real tag/ownership data, so they keep the plain default marker
          if (pin.id.toString().startsWith('mock')) {
            return (
              <Marker
                key={pin.id}
                coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
                title={pin.title}
                description="Demo pin"
                pinColor="orange"
              />
            );
          }

          const tagInfo = getTagInfo(pin.tag);
          const isMine = pin.userId === currentUserId;

          return (
            <Marker
              key={pin.id}
              coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
            >
              {/* fill colour = event category, border colour = ownership, so both are readable at a glance */}
              <View style={[styles.markerDot, { backgroundColor: tagInfo.bg, borderColor: isMine ? '#34C759' : '#0066FF' }]}>
                <View style={[styles.markerDotCore, { backgroundColor: tagInfo.color }]} />
              </View>
              <Callout onPress={() => handleMarkerPress(pin)}>
                <View style={styles.calloutBox}>
                  <Text style={styles.calloutTitle} numberOfLines={1}>{pin.title}</Text>
                  <View style={[styles.calloutTagPill, { backgroundColor: tagInfo.bg }]}>
                    <Text style={[styles.calloutTagText, { color: tagInfo.color }]}>{tagInfo.label}</Text>
                  </View>
                  <Text style={styles.calloutSub}>
                    {isMine ? 'your event, tap for details' : `${pin.spotsLeft} spot(s) left`}
                  </Text>
                </View>
              </Callout>
            </Marker>
          );
        })}
      </ClusteredMapView>

      {/* floating button: an alternative to long-pressing the map, for users
          unfamiliar with the area or who'd rather type an address/postal code */}
      <TouchableOpacity
        style={styles.addPinFab}
        onPress={() => setSearchModalVisible(true)}
        accessibilityLabel="Add an event by searching a location"
      >
        <Ionicons name="add" size={18} color="#fff" />
        <Text style={styles.addPinFabText}>New Event</Text>
      </TouchableOpacity>

      {/* filter button: narrows the map down by category and distance from the user */}
      <TouchableOpacity
        style={styles.filterFab}
        onPress={() => setFilterModalVisible(true)}
        accessibilityLabel="Filter events"
      >
        <Ionicons name="options-outline" size={20} color="#0066FF" />
        {filtersActive && <View style={styles.filterActiveDot} />}
      </TouchableOpacity>

      {/* location search modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={searchModalVisible}
        onRequestClose={() => setSearchModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Drop a Pin by Location</Text>
              <Text style={styles.fieldLabel}>Address, postal code, or coordinates</Text>
              <TextInput
                style={styles.inputField}
                placeholder="e.g. NUS UTown, 138632, or 1.2966, 103.7764"
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholderTextColor="#999"
                autoFocus
                onSubmitEditing={handleSearchLocation}
              />
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => { setSearchModalVisible(false); setSearchQuery(''); }}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.confirmBtn, isSearching && { opacity: 0.6 }]}
                  onPress={handleSearchLocation}
                  disabled={isSearching}
                >
                  {isSearching ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.confirmBtnText}>Search</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* filter modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={filterModalVisible}
        onRequestClose={() => setFilterModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Filter events</Text>

            <Text style={styles.fieldLabel}>Distance from you</Text>
            <View style={styles.tagPickerRow}>
              {RADIUS_OPTIONS.map(km => {
                const selected = filterRadiusKm === km;
                return (
                  <TouchableOpacity
                    key={km}
                    style={[styles.radiusChip, selected && styles.radiusChipSelected]}
                    onPress={() => setFilterRadiusKm(selected ? null : km)}
                  >
                    <Text style={[styles.radiusChipText, selected && styles.radiusChipTextSelected]}>{km} km</Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                style={[styles.radiusChip, filterRadiusKm === null && styles.radiusChipSelected]}
                onPress={() => setFilterRadiusKm(null)}
              >
                <Text style={[styles.radiusChipText, filterRadiusKm === null && styles.radiusChipTextSelected]}>Any</Text>
              </TouchableOpacity>
            </View>
            {!userLocation && (
              <Text style={styles.filterHint}>Turn on location access to filter by distance.</Text>
            )}

            <Text style={[styles.fieldLabel, styles.filterCategoryLabel]}>Category</Text>
            <View style={styles.tagPickerRow}>
              {EVENT_TAGS.map(tag => {
                const selected = filterTags.includes(tag.id);
                return (
                  <TouchableOpacity
                    key={tag.id}
                    style={[
                      styles.tagChip,
                      { borderColor: tag.color, backgroundColor: selected ? tag.bg : '#fff' },
                    ]}
                    onPress={() => setFilterTags(prev =>
                      selected ? prev.filter(id => id !== tag.id) : [...prev, tag.id]
                    )}
                  >
                    <View style={[styles.tagChipDot, { backgroundColor: tag.color }]} />
                    <Text style={[styles.tagChipText, { color: tag.color }]}>{tag.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => { setFilterRadiusKm(null); setFilterTags([]); }}
              >
                <Text style={styles.cancelBtnText}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.confirmBtn} onPress={() => setFilterModalVisible(false)}>
                <Text style={styles.confirmBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* create pin modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={createModalVisible}
        onRequestClose={() => setCreateModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>New MeetU Event</Text>

            <Text style={styles.fieldLabel}>Event name</Text>
            <TextInput
              style={styles.inputField}
              placeholder="e.g. Badminton at UTown"
              value={newTitle}
              onChangeText={setNewTitle}
              placeholderTextColor="#999"
            />

            <Text style={styles.fieldLabel}>Description <Text style={styles.optional}>(optional, max 200 chars)</Text></Text>
            <TextInput
              style={[styles.inputField, styles.textArea]}
              placeholder="What's this event about?"
              value={newDescription}
              onChangeText={(t) => setNewDescription(t.slice(0, 200))}
              placeholderTextColor="#999"
              multiline
            />
            <Text style={styles.charCount}>{newDescription.length}/200</Text>

            <Text style={styles.fieldLabel}>Event type</Text>
            <View style={styles.tagPickerRow}>
              {EVENT_TAGS.map(tag => {
                const selected = newTag === tag.id;
                return (
                  <TouchableOpacity
                    key={tag.id}
                    style={[
                      styles.tagChip,
                      { borderColor: tag.color, backgroundColor: selected ? tag.bg : '#fff' },
                    ]}
                    onPress={() => setNewTag(tag.id)}
                  >
                    <View style={[styles.tagChipDot, { backgroundColor: tag.color }]} />
                    <Text style={[styles.tagChipText, { color: tag.color }]}>{tag.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>Number of spots including the host</Text>
            <TextInput
              style={styles.inputField}
              placeholder="e.g. 4"
              value={newMaxPax}
              onChangeText={setNewMaxPax}
              keyboardType="numeric"
              placeholderTextColor="#999"
            />

            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.fieldLabel}>Private event</Text>
                <Text style={styles.toggleSub}>Joiners need your approval</Text>
              </View>
              <Switch
                value={newIsPrivate}
                onValueChange={setNewIsPrivate}
                trackColor={{ false: '#DDD', true: '#0066FF' }}
                thumbColor="#fff"
              />
            </View>

            <Text style={styles.fieldLabel}>When will the event be hosted</Text>
            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.dateTimeBtn} onPress={() => setShowDatePicker(true)}>
                <Text style={styles.dateTimeBtnText}>
                  {newEventTime.toLocaleDateString([], { month: 'short', day: 'numeric' })}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dateTimeBtn} onPress={() => setShowTimePicker(true)}>
                <Text style={styles.dateTimeBtnText}>
                  {newEventTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </TouchableOpacity>
            </View>

            {showDatePicker && (
              <DateTimePicker
                value={newEventTime}
                mode="date"
                display="default"
                minimumDate={new Date()}
                onChange={(event, selectedDate) => {
                  setShowDatePicker(false);
                  if (selectedDate) {
                    const updated = new Date(newEventTime);
                    updated.setFullYear(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
                    setNewEventTime(updated);
                  }
                }}
              />
            )}
            {showTimePicker && (
              <DateTimePicker
                value={newEventTime}
                mode="time"
                display="default"
                onChange={(event, selectedTime) => {
                  setShowTimePicker(false);
                  if (selectedTime) {
                    const updated = new Date(newEventTime);
                    updated.setHours(selectedTime.getHours(), selectedTime.getMinutes());
                    setNewEventTime(updated);
                  }
                }}
              />
            )}

            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setCreateModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.confirmBtn} onPress={handleDropPin}>
                <Text style={styles.confirmBtnText}>Drop Pin</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* pin detail modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={detailModalVisible}
        onRequestClose={() => setDetailModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {selectedPin && (
              <>
                <View style={styles.detailHeader}>
                  <Text style={[styles.modalTitle, styles.detailTitleText]}>{selectedPin.title}</Text>
                  <View style={[styles.tagPill, { backgroundColor: getTagInfo(selectedPin.tag).bg }]}>
                    <Text style={[styles.tagPillText, { color: getTagInfo(selectedPin.tag).color }]}>
                      {getTagInfo(selectedPin.tag).label}
                    </Text>
                  </View>
                  {selectedPin.isPrivate && (
                    <View style={styles.privateBadge}>
                      <Text style={styles.privateBadgeText}>Private</Text>
                    </View>
                  )}
                </View>

                {selectedPin.isRestricted ? (
                  <Text style={styles.restrictedNotice}>
                    This pin is private, details are revealed upon the host admitting you as an attendee.
                  </Text>
                ) : (
                  <>
                    {selectedPin.description ? (
                      <Text style={styles.detailDescription}>{selectedPin.description}</Text>
                    ) : null}

                    {selectedPin.eventTime ? (
                      <Text style={styles.detailEventTime}>
                        Date: {new Date(selectedPin.eventTime).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        {'  '}
                        Time: {new Date(selectedPin.eventTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    ) : null}

                    {formatStartCountdown(selectedPin.eventTime, now) ? (
                      <View style={styles.timerRow}>
                        <Ionicons name="hourglass-outline" size={13} color="#0066FF" />
                        <Text style={[styles.timerText, styles.startTimerText]}>
                          {formatStartCountdown(selectedPin.eventTime, now)}
                        </Text>
                      </View>
                    ) : null}
                  </>
                )}

                <Text style={styles.detailSpots}>
                  {spotsLeft > 0 ? `${spotsLeft} spot(s) left of ${selectedPin.maxPax}` : 'Event is full'}
                </Text>

                {/* Attendee dots */}
                <View style={styles.attendeeDots}>
                  {Array.from({ length: selectedPin.maxPax }).map((_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        i < (selectedPin.attendeeCount ?? 0) ? styles.dotFilled : styles.dotEmpty,
                      ]}
                    />
                  ))}
                </View>

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setDetailModalVisible(false)}
                  >
                    <Text style={styles.cancelBtnText}>Close</Text>
                  </TouchableOpacity>

                  {!isOwner && (
                    <TouchableOpacity
                      style={[styles.chatBtn]}
                      onPress={() => {
                        setDetailModalVisible(false);
                        startChat({
                          currentUserId,
                          otherUserId: selectedPin.userId,
                          pinId: selectedPin.id.toString(),
                          otherUserName: 'Pin Owner',
                          navigation,
                        });
                      }}
                    >
                      <Text style={styles.confirmBtnText}>Chat</Text>
                    </TouchableOpacity>
                  )}

                  {isOwner ? (
                    <TouchableOpacity style={styles.deleteBtn} onPress={handleDeletePin}>
                      <Text style={styles.confirmBtnText}>Delete</Text>
                    </TouchableOpacity>
                  ) : hasJoined ? (
                    <View style={[styles.confirmBtn, { opacity: 0.5 }]}>
                      <Text style={styles.confirmBtnText}>Joined</Text>
                    </View>
                  ) : hasPending ? (
                    <View style={[styles.confirmBtn, { opacity: 0.5 }]}>
                      <Text style={styles.confirmBtnText}>Pending</Text>
                    </View>
                  ) : spotsLeft > 0 ? (
                    <TouchableOpacity style={styles.confirmBtn} onPress={handleJoin}>
                      <Text style={styles.confirmBtnText}>
                        {selectedPin.isPrivate ? 'Request' : 'Join'}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={[styles.confirmBtn, { opacity: 0.5 }]}>
                      <Text style={styles.confirmBtnText}>Full</Text>
                    </View>
                  )}
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

// used for navigation within the navigation taskbar
function MainTabs({ route }) {
  const userId = route.params?.userId;
  const insets = useSafeAreaInsets();
  const unreadCount = useUnreadCount(userId);
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: '#0066FF',
        tabBarInactiveTintColor: '#999',
        tabBarStyle: {
          backgroundColor: '#fff',
          borderTopColor: '#EEE',
          height: 60 + insets.bottom,
          paddingBottom: insets.bottom + 8,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarIcon: ({ color, size }) => {
          let iconName;
          switch (route.name) {
            case 'Map':
              iconName = 'map-outline';
              break;
            case 'Profile':
              iconName = 'person-circle-outline';
              break;
            case 'Match':
              iconName = 'heart-outline';
              break;
            case 'Chats':
              iconName = 'chatbox-outline';
              break;
            case 'Rewards':
              iconName = 'gift-outline';
              break;
          }
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Map" options={{ tabBarLabel: 'Map' }}>
        {(props) => <MapScreen {...props} userId={userId} />}
      </Tab.Screen>
      <Tab.Screen name="Match" options={{ tabBarLabel: 'Match' }}>
        {(props) => <MatchScreen {...props} userId={userId} />}
      </Tab.Screen>
      <Tab.Screen
        name="Chats"
        options={{
          tabBarLabel: 'Chats',
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: styles.chatsBadge,
        }}
      >
        {(props) => <ChatsScreen {...props} userId={userId} />}
      </Tab.Screen>
      <Tab.Screen name="Rewards" options={{ tabBarLabel: 'Rewards' }}>
        {(props) => <RewardsScreen {...props} userId={userId} />}
      </Tab.Screen>
      <Tab.Screen name="Profile" options={{ tabBarLabel: 'Profile' }}>
        {() => <ProfileScreen userId={userId} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

function LoginScreenWrapper({ navigation }) {
  const handleLoginSuccess = async (userId) => {
    try {
      await axios.get(`${BASE_URL}/api/profile/${userId}`, { headers: await authHeaders() });
      navigation.replace('MainTabs', { userId });
    } catch (error) {
      if (error.response?.status === 404) {
        navigation.replace('ProfileSetup', { userId });
      } else {
        navigation.replace('MainTabs', { userId });
      }
    }
  };
  return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
}

export default function App() {
  return (
    <SafeAreaProvider>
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
    </SafeAreaProvider>
  );
}


// ui settings, do follow the colour and minimalistic formats
const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { width: '100%', height: '100%' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7FA' },

  // floating "add pin by location" button
  addPinFab: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 26,
    backgroundColor: '#0066FF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
  addPinFabText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  // floating filter button, top-right so it doesn't compete with the "New Event" button
  filterFab: {
    position: 'absolute',
    top: 60,
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 6,
  },
  filterActiveDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0066FF',
  },

  // radius chips in the filter modal
  radiusChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16,
    borderWidth: 1.5, borderColor: '#DDD', backgroundColor: '#fff',
  },
  radiusChipSelected: { borderColor: '#0066FF', backgroundColor: '#E7EEFC' },
  radiusChipText: { fontSize: 13, fontWeight: '600', color: '#666' },
  radiusChipTextSelected: { color: '#0066FF' },
  filterHint: { fontSize: 12, color: '#999', marginTop: -6, marginBottom: 12 },
  filterCategoryLabel: { marginTop: 4 },

  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContent: {
    width: '88%',
    padding: 24,
    backgroundColor: '#fff',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#1A1A2E', marginBottom: 16 },

  fieldLabel: { fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 4 },
  optional: { fontWeight: '400', color: '#999' },
  inputField: {
    borderWidth: 1, borderColor: '#DDD', borderRadius: 8,
    padding: 10, fontSize: 14, color: '#333', backgroundColor: '#F9F9F9', marginBottom: 12,
  },
  textArea: { height: 72, textAlignVertical: 'top' },
  charCount: { fontSize: 11, color: '#999', textAlign: 'right', marginTop: -8, marginBottom: 12 },

  toggleRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 12, marginTop: 4,
  },
  toggleSub: { fontSize: 12, color: '#999', marginTop: 2 },

  dateTimeBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    backgroundColor: '#F0F0F0', alignItems: 'center',
  },
  dateTimeBtnText: { color: '#333', fontWeight: '600', fontSize: 14 },

  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 12 },
  cancelBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    backgroundColor: '#F0F0F0', alignItems: 'center',
  },
  cancelBtnText: { color: '#333', fontWeight: '600', fontSize: 14 },
  confirmBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    backgroundColor: '#0066FF', alignItems: 'center',
  },
  confirmBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  chatBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    backgroundColor: '#34C759', alignItems: 'center',
  },
  deleteBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    backgroundColor: '#FF3B30', alignItems: 'center',
  },

  detailHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 },
  detailTitleText: { marginBottom: 0, flexShrink: 1 },
  privateBadge: {
    backgroundColor: '#FFF3CD', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2,
  },
  privateBadgeText: { fontSize: 11, color: '#856404', fontWeight: '600' },
  detailDescription: { fontSize: 14, color: '#555', marginBottom: 12, lineHeight: 20 },
  restrictedNotice: {
    fontSize: 13, color: '#856404', backgroundColor: '#FFF3CD',
    borderRadius: 8, padding: 10, marginBottom: 12, lineHeight: 18, fontStyle: 'italic',
  },
  detailEventTime: { fontSize: 13, fontWeight: '600', color: '#555', marginBottom: 8 },
  timerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  timerText: { fontSize: 12, color: '#888', fontWeight: '600' },
  startTimerText: { color: '#0066FF' },
  detailSpots: { fontSize: 13, fontWeight: '600', color: '#0066FF', marginBottom: 8 },
  attendeeDots: { flexDirection: 'row', gap: 6, marginBottom: 20 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  dotFilled: { backgroundColor: '#0066FF' },
  dotEmpty: { backgroundColor: '#DDD' },

  // colour-coded event category pill, shown in the detail modal header
  tagPill: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  tagPillText: { fontSize: 11, fontWeight: '600' },

  // same category picker chips used in the create-pin form
  tagPickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  tagChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, borderWidth: 1.5,
  },
  tagChipDot: { width: 8, height: 8, borderRadius: 4 },
  tagChipText: { fontSize: 12, fontWeight: '600' },

  // custom map marker: outer ring = ownership, inner dot = event category
  markerDot: {
    width: 26, height: 26, borderRadius: 13, borderWidth: 3,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff',
  },
  markerDotCore: { width: 12, height: 12, borderRadius: 6 },

  calloutBox: { minWidth: 140, maxWidth: 200, padding: 4, gap: 4 },
  calloutTitle: { fontSize: 14, fontWeight: '700', color: '#1A1A2E' },
  calloutTagPill: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  calloutTagText: { fontSize: 10, fontWeight: '600' },
  calloutSub: { fontSize: 12, color: '#666' },

  // custom cluster bubble (the library's default one wasn't showing up reliably on Android)
  clusterBubble: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#0066FF', borderWidth: 3, borderColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3, shadowRadius: 3, elevation: 4,
  },
  clusterBubbleText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  // colour for the unread-count badge on the Chats tab icon
  chatsBadge: { backgroundColor: '#FF3B30' },
});