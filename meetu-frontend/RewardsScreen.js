import React, { useState, useCallback } from 'react';
import {
  StyleSheet, View, Text, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, SafeAreaView,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import axios from 'axios';
import { BACKEND_URL } from './config';
import { authHeaders } from './authHeaders';
import PointsBadge from './PointsBadge';
import { REWARDS } from './rewards';

// a single reward card: cost, and a claim button that turns green and reads
// "Claimed" once redeemed. "claimed" only lasts for this visit to the page
// (there's no saved record of past claims yet, just the points being
// taken off, which is the part that actually matters)
function RewardCard({ reward, points, claimed, onClaim, claiming }) {
  const canAfford = points >= reward.cost;
  return (
    <View style={styles.card}>
      <View style={styles.cardText}>
        <Text style={styles.cardLabel}>{reward.label}</Text>
        <Text style={styles.cardCost}>{reward.cost} points</Text>
      </View>
      <TouchableOpacity
        style={[
          styles.claimBtn,
          claimed && styles.claimBtnClaimed,
          !claimed && !canAfford && styles.claimBtnDisabled,
        ]}
        onPress={() => onClaim(reward)}
        disabled={claimed || claiming}
      >
        <Text style={[styles.claimBtnText, claimed && styles.claimBtnTextClaimed]}>
          {claimed ? 'Claimed' : 'Claim'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export default function RewardsScreen({ userId }) {
  const [points, setPoints] = useState(0);
  const [loading, setLoading] = useState(true);
  const [claimedIds, setClaimedIds] = useState(new Set());
  const [claimingId, setClaimingId] = useState(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      fetchPoints();
    }, [userId])
  );

  const fetchPoints = async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${BACKEND_URL}/api/profile/${userId}`, { headers: await authHeaders() });
      setPoints(response.data.points ?? 0);
    } catch (error) {
      console.error('Failed to fetch points:', error);
      Alert.alert('Error', 'Could not load your points.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaim = async (reward) => {
    if (points < reward.cost) {
      Alert.alert('Not enough points', `You need ${reward.cost} points to claim this reward.`);
      return;
    }
    setClaimingId(reward.id);
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/rewards/claim`,
        { rewardId: reward.id },
        { headers: await authHeaders() }
      );
      setPoints(response.data.remainingPoints);
      setClaimedIds(prev => new Set(prev).add(reward.id));
    } catch (error) {
      const msg = error.response?.data?.error || 'Could not claim this reward.';
      Alert.alert('Error', msg);
    } finally {
      setClaimingId(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.header}>Rewards</Text>
        <View style={styles.pointsWrap}>
          <PointsBadge points={points} />
        </View>

        {REWARDS.map(reward => (
          <RewardCard
            key={reward.id}
            reward={reward}
            points={points}
            claimed={claimedIds.has(reward.id)}
            claiming={claimingId === reward.id}
            onClaim={handleClaim}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F7FA' },
  scroll: { padding: 24, paddingBottom: 48 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7FA' },

  header: { fontSize: 22, fontWeight: 'bold', color: '#1A1A2E', textAlign: 'center', marginBottom: 12 },
  pointsWrap: { marginBottom: 24 },

  card: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fff', borderRadius: 16, padding: 18, marginBottom: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 3,
  },
  cardText: { flex: 1, marginRight: 12 },
  cardLabel: { fontSize: 15, fontWeight: '600', color: '#1A1A2E', marginBottom: 4 },
  cardCost: { fontSize: 13, color: '#999' },

  claimBtn: {
    backgroundColor: '#0066FF', borderRadius: 10,
    paddingVertical: 10, paddingHorizontal: 18,
  },
  claimBtnDisabled: { backgroundColor: '#CCCCCC' },
  claimBtnClaimed: { backgroundColor: '#E3F5EF' },
  claimBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  claimBtnTextClaimed: { color: '#0F8A6C' },
});
