import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet, View, Text, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, SafeAreaView,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import axios from 'axios';
import { supabase } from './supabase';
import { BACKEND_URL } from './config';
import { authHeaders } from './authHeaders';
import { getTagInfo } from './eventTags';

// placeholder for profile photo until we implement image upload
function PhotoPlaceholder({ username }) {
  const initial = username ? username[0].toUpperCase() : '?';
  return (
    <View style={styles.photoPlaceholder}>
      <Text style={styles.photoInitial}>{initial}</Text>
    </View>
  );
}

// renders a row of non-interactive chips (hobbies, interests)
function ChipRow({ items }) {
  if (!items || items.length === 0) return <Text style={styles.emptyText}>None selected</Text>;
  return (
    <View style={styles.chipRow}>
      {items.map(item => (
        <View key={item} style={styles.chip}>
          <Text style={styles.chipText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

// a single row in the hosting/attending lists — tag colour dot + title + date,
// with a muted "Past" label once the event's scheduled time has gone by
function EventRow({ event }) {
  const tagInfo = getTagInfo(event.tag);
  const isPast = event.eventTime ? new Date(event.eventTime) < new Date() : false;
  return (
    <View style={styles.eventRow}>
      <View style={[styles.eventTagDot, { backgroundColor: tagInfo.color }]} />
      <View style={styles.eventRowText}>
        <Text style={styles.eventTitle} numberOfLines={1}>{event.title}</Text>
        <Text style={styles.eventMeta}>
          {event.eventTime
            ? new Date(event.eventTime).toLocaleDateString([], { month: 'short', day: 'numeric' })
            : 'No date set'}
          {isPast ? ' · Past' : ''}
        </Text>
      </View>
    </View>
  );
}

// upcoming events first (soonest first), past events after (most recent first)
function sortEvents(events) {
  const now = Date.now();
  const upcoming = events.filter(e => !e.eventTime || new Date(e.eventTime) >= now)
    .sort((a, b) => new Date(a.eventTime) - new Date(b.eventTime));
  const past = events.filter(e => e.eventTime && new Date(e.eventTime) < now)
    .sort((a, b) => new Date(b.eventTime) - new Date(a.eventTime));
  return [...upcoming, ...past];
}

function EventListSection({ title, events, emptyText }) {
  return (
    <View style={[styles.card, styles.sectionSpacing]}>
      <Text style={styles.sectionLabel}>{title}</Text>
      {events.length === 0 ? (
        <Text style={styles.emptyText}>{emptyText}</Text>
      ) : (
        sortEvents(events).map(event => <EventRow key={event.id} event={event} />)
      )}
    </View>
  );
}

export default function ProfileScreen({ userId }) {
  const navigation = useNavigation();
  const [profile, setProfile] = useState(null);
  const [eventsData, setEventsData] = useState({ hosted: [], attending: [] });
  const [loading, setLoading] = useState(true);

  // fetch profile every time this tab comes into focus
  // useFocusEffect ensures the profile refreshes after editing
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      fetchProfileData();
    }, [userId])
  );

  const fetchProfileData = async () => {
    setLoading(true);
    try {
      const [profileRes, eventsRes] = await Promise.all([
        axios.get(`${BACKEND_URL}/api/profile/${userId}`),
        // events are supplementary to the profile — if this fails, fall back
        // to empty lists instead of blocking the whole page on it
        axios.get(`${BACKEND_URL}/api/profile/events`, { headers: await authHeaders() })
          .catch(() => ({ data: { hosted: [], attending: [] } })),
      ]);
      setProfile(profileRes.data);
      setEventsData(eventsRes.data);
    } catch (error) {
      console.error('Failed to fetch profile:', error);
      Alert.alert('Error', 'Could not load profile. Is the backend running?');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            await supabase.auth.signOut();
            navigation.replace('Login');
          },
        },
      ]
    );
  };

  const handleEditProfile = () => {
    // pass existing profile data to ProfileSetupScreen so fields are pre-filled and data that was previously filled doesn't need to be filled again
    // ^ user experience feature
    navigation.navigate('ProfileSetup', { userId, existingProfile: profile });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>No profile found.</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>

        {/* Profile card */}
        <View style={styles.card}>
          <PhotoPlaceholder username={profile.username} />
          <Text style={styles.username}>{profile.username}</Text>
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

          {/* stat counts double as a lightweight participation signal —
              friends is a placeholder until the connections feature exists */}
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{eventsData.hosted.length}</Text>
              <Text style={styles.statLabel}>Hosted</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{eventsData.attending.length}</Text>
              <Text style={styles.statLabel}>Attending</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>—</Text>
              <Text style={styles.statLabel}>Friends</Text>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Basic info */}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Faculty</Text>
            <Text style={styles.infoValue}>{profile.faculty}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Degree</Text>
            <Text style={styles.infoValue}>{profile.degree}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Year</Text>
            <Text style={styles.infoValue}>Year {profile.year}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Age</Text>
            <Text style={styles.infoValue}>{profile.age}</Text>
          </View>

          <View style={styles.divider} />

          {/* Hobbies */}
          <Text style={styles.sectionLabel}>Hobbies</Text>
          <ChipRow items={profile.hobbies} />

          {/* Interests */}
          <Text style={styles.sectionLabel}>Interests</Text>
          <ChipRow items={profile.interests} />
        </View>

        <EventListSection
          title="Hosting"
          events={eventsData.hosted}
          emptyText="You haven't hosted any events yet."
        />

        <EventListSection
          title="Attending"
          events={eventsData.attending}
          emptyText="You haven't joined any events yet."
        />

        {/* Posts feature doesn't exist yet — placeholder so the layout is ready for it */}
        <View style={[styles.card, styles.sectionSpacing]}>
          <Text style={styles.sectionLabel}>Posts</Text>
          <View style={styles.comingSoonBox}>
            <Text style={styles.comingSoonText}>Posts are coming soon</Text>
          </View>
        </View>

        {/* Edit Profile button */}
        <TouchableOpacity style={styles.editButton} onPress={handleEditProfile}>
          <Text style={styles.editButtonText}>Edit Profile</Text>
        </TouchableOpacity>

        {/* Log Out button */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

// ui settings for profile screen
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F7FA' },
  scroll: { padding: 24, paddingBottom: 48 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7FA' },

  // photo placeholder
  photoPlaceholder: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#0066FF',
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  photoInitial: { fontSize: 36, fontWeight: 'bold', color: '#fff' },

  // card
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  username: { fontSize: 22, fontWeight: 'bold', color: '#1A1A2E', textAlign: 'center', marginBottom: 6 },
  bio: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 8 },
  divider: { height: 1, backgroundColor: '#F0F0F0', marginVertical: 16 },
  sectionSpacing: { marginTop: 16 },

  // stats row (hosted / attending / friends placeholder)
  statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  statItem: { alignItems: 'center', paddingHorizontal: 20 },
  statNumber: { fontSize: 18, fontWeight: 'bold', color: '#1A1A2E' },
  statLabel: { fontSize: 12, color: '#999', marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: '#F0F0F0' },

  // hosting / attending event rows
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  eventTagDot: { width: 10, height: 10, borderRadius: 5 },
  eventRowText: { flex: 1 },
  eventTitle: { fontSize: 14, fontWeight: '600', color: '#1A1A2E' },
  eventMeta: { fontSize: 12, color: '#999', marginTop: 2 },

  // posts placeholder
  comingSoonBox: {
    borderWidth: 1, borderColor: '#E5E5E5', borderStyle: 'dashed', borderRadius: 12,
    paddingVertical: 24, alignItems: 'center',
  },
  comingSoonText: { fontSize: 13, color: '#999' },

  // info rows
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  infoLabel: { fontSize: 14, color: '#999', fontWeight: '500' },
  infoValue: { fontSize: 14, color: '#1A1A2E', fontWeight: '600' },

  // sections
  sectionLabel: { fontSize: 13, fontWeight: '600', color: '#999', marginBottom: 10, marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 },

  // chips
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: '#F0F4FF', borderWidth: 1, borderColor: '#D0DCFF' },
  chipText: { fontSize: 13, color: '#0066FF', fontWeight: '500' },
  emptyText: { fontSize: 14, color: '#ccc', marginBottom: 16 },

  // buttons
  editButton: {
    backgroundColor: '#0066FF', padding: 16, borderRadius: 12,
    alignItems: 'center', marginTop: 20,
  },
  editButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  logoutButton: { alignItems: 'center', marginTop: 16, padding: 12 },
  logoutText: { color: '#FF3B30', fontSize: 14, fontWeight: '500' },
});
