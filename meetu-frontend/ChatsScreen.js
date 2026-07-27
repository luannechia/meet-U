import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, ActivityIndicator, SafeAreaView,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabase';
import axios from 'axios';
import { BACKEND_URL } from './config';
import { authHeaders } from './authHeaders';

export default function ChatsScreen({ userId, navigation }) {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      fetchConversations();
    }, [userId])
  );

  const fetchConversations = async () => {
    // fetch all conversations the current user is part of
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Failed to load chats:', error.message);
      setLoading(false);
      return;
    }

    // for each conversation, get the other user's profile and the last message
    const enriched = await Promise.all(
      (data ?? []).map(async (conv) => {
        const otherId = conv.user1_id === userId ? conv.user2_id : conv.user1_id;

        // fetch the other user's username from our backend profile API
        let otherUsername = 'Unknown';
        try {
          const { data: profileData } = await axios.get(`${BACKEND_URL}/api/profile/${otherId}`, { headers: await authHeaders() });
          otherUsername = profileData?.username ?? 'Unknown';
        } catch (e) {
          // if the profile is not found, keep 'Unknown'
        }

        // fetch the most recent message in this thread
        const { data: lastMsgData } = await supabase
          .from('messages')
          .select('content, created_at, sender_id')
          .eq('conversation_id', conv.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        return {
          ...conv,
          otherUserId: otherId,
          otherUserName: otherUsername,
          lastMessage: lastMsgData?.content ?? 'No messages yet',
          lastMessageTime: lastMsgData?.created_at ?? conv.created_at,
          lastSenderId: lastMsgData?.sender_id,
        };
      })
    );

    setConversations(enriched);
    setLoading(false);
  };

  const openChat = (conv) => {
    navigation.navigate('ChatRoom', {
      conversationId: conv.id,
      otherUserName: conv.otherUserName,
      currentUserId: userId,
    });
  };

  // format the time for the messages
  const formatTime = (iso) => {
    const date = new Date(iso);
    const now = new Date();
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));

    if (diffDays === 0)
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays === 1) return 'Yesterday';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const renderItem = ({ item }) => {
    const preview =
      item.lastSenderId === userId
        ? `You: ${item.lastMessage}`
        : item.lastMessage;

    return (
      <TouchableOpacity style={styles.row} onPress={() => openChat(item)} activeOpacity={0.7}>
        {/* Avatar placeholder */}
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {item.otherUserName.charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={styles.name} numberOfLines={1}>{item.otherUserName}</Text>
            <Text style={styles.time}>{formatTime(item.lastMessageTime)}</Text>
          </View>
          <Text style={styles.preview} numberOfLines={1}>{preview}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Chats</Text>
      </View>

      {conversations.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyEmoji}>💬</Text>
          <Text style={styles.emptyTitle}>No chats yet</Text>
          <Text style={styles.emptySub}>
            Match with someone or tap a pin on the map to start chatting.
          </Text>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          ItemSeparatorComponent={() => <View style={styles.divider} />}
        />
      )}
    </SafeAreaView>
  );
}

// ui settings for the chat screen
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F5F7FA' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  headerTitle: { fontSize: 26, fontWeight: '800', color: '#1A1A2E' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#fff',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '700' },

  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  name: { fontSize: 15, fontWeight: '700', color: '#1A1A2E', flex: 1, marginRight: 8 },
  time: { fontSize: 12, color: '#999' },
  preview: { fontSize: 13, color: '#666' },

  divider: { height: 1, backgroundColor: '#F0F0F0', marginLeft: 76 },

  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#1A1A2E', marginBottom: 6 },
  emptySub: { fontSize: 14, color: '#999', textAlign: 'center', lineHeight: 20 },
});
