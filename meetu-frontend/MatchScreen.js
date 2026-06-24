import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, ActivityIndicator, SafeAreaView, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import axios from 'axios';
import { startChat } from './startChat';

const BACKEND_URL = 'http://192.168.0.5:5050';

// Colour for the compatibility arc — green at 80+, blue at 50+, grey below
const compatColour = (pct) => {
  if (pct >= 80) return '#00C48C';
  if (pct >= 50) return '#0066FF';
  return '#C0C0C0';
};

// Small pill tag for shared hobbies / interests
function Tag({ label, colour }) {
  return (
    <View style={[styles.tag, { backgroundColor: colour + '18', borderColor: colour + '44' }]}>
      <Text style={[styles.tagText, { color: colour }]}>{label}</Text>
    </View>
  );
}

// Circular compatibility score badge
function CompatBadge({ pct }) {
  const colour = compatColour(pct);
  return (
    <View style={[styles.badge, { borderColor: colour }]}>
      <Text style={[styles.badgeNum, { color: colour }]}>{pct}</Text>
      <Text style={[styles.badgePct, { color: colour }]}>%</Text>
    </View>
  );
}

function MatchCard({ item, currentUserId, navigation }) {
  const colour = compatColour(item.compatibility);
  const yearLabel = `Year ${item.year}`;

  return (
    <View style={styles.card}>
      {/* Top row: avatar initial + name/meta + badge */}
      <View style={styles.cardTop}>
        <View style={[styles.avatar, { backgroundColor: colour + '22', borderColor: colour }]}>
          <Text style={[styles.avatarText, { color: colour }]}>
            {item.username.charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={styles.cardMeta}>
          <Text style={styles.cardName}>{item.username}</Text>
          <Text style={styles.cardSub}>{item.faculty} · {item.degree}</Text>
          <Text style={styles.cardSub}>{yearLabel} · Age {item.age}</Text>
        </View>

        <CompatBadge pct={item.compatibility} />
      </View>

      {/* Bio */}
      {item.bio ? (
        <Text style={styles.bio} numberOfLines={2}>{item.bio}</Text>
      ) : null}

      {/* Shared tags */}
      {(item.sharedHobbies.length > 0 || item.sharedInterests.length > 0) && (
        <View style={styles.tagSection}>
          <Text style={styles.tagLabel}>You both like</Text>
          <View style={styles.tagRow}>
            {item.sharedHobbies.slice(0, 3).map(h => (
              <Tag key={h} label={h} colour="#0066FF" />
            ))}
            {item.sharedInterests.slice(0, 3).map(i => (
              <Tag key={i} label={i} colour="#00C48C" />
            ))}
          </View>
        </View>
      )}

      {/* Chat button */}
      <TouchableOpacity
        style={[styles.chatBtn, { backgroundColor: colour }]}
        onPress={() =>
          startChat({
            currentUserId,
            otherUserId: item.userId,
            otherUserName: item.username,
            navigation,
          })
        }
      >
        <Text style={styles.chatBtnText}>Start chat →</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function MatchScreen({ userId, navigation }) {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchMatches = async () => {
    try {
      setError(null);
      const { data } = await axios.get(`${BACKEND_URL}/api/match/${userId}`);
      setMatches(data);
    } catch (err) {
      console.error('Failed to fetch matches:', err);
      setError('Could not load matches. Is the backend running?');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Reload every time the tab is focused
  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchMatches();
    }, [userId])
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchMatches();
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0066FF" />
        <Text style={styles.loadingText}>Finding your matches...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorEmoji}>⚠️</Text>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={() => { setLoading(true); fetchMatches(); }}>
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Match</Text>
        <Text style={styles.headerSub}>
          {matches.length > 0
            ? `${matches.length} people you'll click with`
            : 'No matches yet'}
        </Text>
      </View>

      {matches.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyEmoji}>🔍</Text>
          <Text style={styles.emptyTitle}>No matches found</Text>
          <Text style={styles.emptySub}>
            Update your profile interests and preferences to find people to connect with.
          </Text>
        </View>
      ) : (
        <FlatList
          data={matches}
          keyExtractor={(item) => item.userId}
          renderItem={({ item }) => (
            <MatchCard item={item} currentUserId={userId} navigation={navigation} />
          )}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0066FF" />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F5F7FA' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { marginTop: 12, fontSize: 14, color: '#999' },

  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  headerTitle: { fontSize: 26, fontWeight: '800', color: '#1A1A2E' },
  headerSub: { fontSize: 13, color: '#999', marginTop: 2 },

  list: { padding: 16, gap: 12 },

  // ── Card ──────────────────────────────────────────────────────────────────
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: { fontSize: 22, fontWeight: '700' },
  cardMeta: { flex: 1 },
  cardName: { fontSize: 16, fontWeight: '700', color: '#1A1A2E' },
  cardSub: { fontSize: 12, color: '#888', marginTop: 1 },

  // Compatibility badge
  badge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeNum: { fontSize: 16, fontWeight: '800', lineHeight: 18 },
  badgePct: { fontSize: 9, fontWeight: '600', lineHeight: 10 },

  bio: { fontSize: 13, color: '#555', lineHeight: 18, marginBottom: 10 },

  // Tags
  tagSection: { marginBottom: 12 },
  tagLabel: { fontSize: 11, fontWeight: '600', color: '#999', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  tagText: { fontSize: 12, fontWeight: '600' },

  // Chat button
  chatBtn: {
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  chatBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  // Empty / error states
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#1A1A2E', marginBottom: 6 },
  emptySub: { fontSize: 14, color: '#999', textAlign: 'center', lineHeight: 20 },

  errorEmoji: { fontSize: 40, marginBottom: 12 },
  errorText: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 16 },
  retryBtn: { backgroundColor: '#0066FF', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 8 },
  retryText: { color: '#fff', fontWeight: '600' },
});