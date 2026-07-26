import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList,
  KeyboardAvoidingView, Platform, StyleSheet, ActivityIndicator,
  SafeAreaView, Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabase';

// how many messages the person who started the chat can send before the
// other person has to approve the conversation
const MAX_PENDING_MESSAGES = 3;

export default function ChatRoomScreen({ route }) {
  const { conversationId, otherUserName, currentUserId } = route.params;

  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null); // { status, initiator_id, user1_id, user2_id }
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState(false); // approve/deny button loading state
  const flatListRef = useRef(null);

  // existing messages + conversation status, fetched together
  useEffect(() => {
    const fetchData = async () => {
      const [{ data: msgData, error: msgError }, { data: convData, error: convError }] = await Promise.all([
        supabase
          .from('messages')
          .select('*')
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: true }),
        supabase
          .from('conversations')
          .select('status, initiator_id, user1_id, user2_id')
          .eq('id', conversationId)
          .single(),
      ]);

      if (!msgError) setMessages(msgData ?? []);
      if (convError) {
        console.error('Failed to load conversation status:', convError.message);
      } else {
        setConversation(convData);
      }
      setLoading(false);
    };

    fetchData();
  }, [conversationId]);

  // which last_read_at column belongs to the current user
  const myReadColumn = conversation
    ? (conversation.user1_id === currentUserId ? 'user1_last_read_at' : 'user2_last_read_at')
    : null;

  const markAsRead = async () => {
    if (!myReadColumn) return;
    const { error } = await supabase
      .from('conversations')
      .update({ [myReadColumn]: new Date().toISOString() })
      .eq('id', conversationId);
    if (error) console.error('Failed to mark as read:', error.message);
  };

  // mark as read once the conversation has loaded, and again every time this
  // screen regains focus (e.g. navigating back into an already-open chat)
  useFocusEffect(
    React.useCallback(() => {
      if (myReadColumn) markAsRead();
    }, [myReadColumn])
  );

  // subscribe to new messages in real time
  useEffect(() => {
    const channel = supabase
      .channel(`room:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          setMessages((prev) => {
            // Avoid duplicates if we already added this message to the screen right when it was sent
            if (prev.find((m) => m.id === payload.new.id)) return prev;
            return [...prev, payload.new];
          });
          // if the other person just sent this while I'm looking at the screen,
          // count it as read immediately rather than waiting for a refocus
          if (payload.new.sender_id !== currentUserId) markAsRead();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  // subscribe to the conversation's status changing, for example the other person
  // approves/denies while this screen is already open
  useEffect(() => {
    const channel = supabase
      .channel(`conv-status:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversations',
          filter: `id=eq.${conversationId}`,
        },
        (payload) => {
          setConversation((prev) => (prev ? { ...prev, status: payload.new.status } : prev));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  const isInitiator = conversation?.initiator_id === currentUserId;
  const isPending = conversation?.status === 'pending';
  const isDenied = conversation?.status === 'denied';

  // how many messages the initiator has sent so far, only relevant while
  // the conversation is still pending approval
  const initiatorMessageCount = conversation
    ? messages.filter((m) => m.sender_id === conversation.initiator_id).length
    : 0;

  const initiatorHitLimit = isPending && isInitiator && initiatorMessageCount >= MAX_PENDING_MESSAGES;
  const inputDisabled = isDenied; // frozen for both sides once declined
  const canSend = text.trim().length > 0 && !inputDisabled && !initiatorHitLimit;

  // user send messages
  const sendMessage = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (isDenied) {
      Alert.alert('Conversation declined', `${otherUserName} declined this message request.`);
      return;
    }
    if (initiatorHitLimit) {
      Alert.alert(
        'Message limit reached',
        `You've sent ${MAX_PENDING_MESSAGES} messages. Wait for ${otherUserName} to accept before sending more.`
      );
      return;
    }

    setText('');

    const { error } = await supabase.from('messages').insert({
      conversation_id: conversationId,
      sender_id: currentUserId,
      content: trimmed,
    });

    if (error) console.error('Send failed:', error.message);
  };

  const handleApprove = async () => {
    setDeciding(true);
    const { error } = await supabase
      .from('conversations')
      .update({ status: 'approved' })
      .eq('id', conversationId);
    if (error) {
      console.error('Failed to approve:', error.message);
    } else {
      setConversation((prev) => ({ ...prev, status: 'approved' }));
    }
    setDeciding(false);
  };

  const handleDeny = async () => {
    setDeciding(true);
    const { error } = await supabase
      .from('conversations')
      .update({ status: 'denied' })
      .eq('id', conversationId);
    if (error) {
      console.error('Failed to deny:', error.message);
    } else {
      setConversation((prev) => ({ ...prev, status: 'denied' }));
    }
    setDeciding(false);
  };

  // auto-scroll to bottom when messages change
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages]);

  const renderMessage = ({ item }) => {
    const isMine = item.sender_id === currentUserId;
    return (
      <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
        <Text style={[styles.bubbleText, isMine ? styles.textMine : styles.textTheirs]}>
          {item.content}
        </Text>
        <Text style={[styles.timestamp, isMine ? styles.timestampMine : styles.timestampTheirs]}>
          {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>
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
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={90}
      >
        {/* Receiver sees an approve/deny prompt for a first-time message request */}
        {isPending && !isInitiator && (
          <View style={styles.requestBanner}>
            <Text style={styles.requestBannerText}>
              {otherUserName} wants to start a conversation with you.
            </Text>
            <View style={styles.requestBtnRow}>
              <TouchableOpacity
                style={[styles.requestBtn, styles.denyBtn]}
                onPress={handleDeny}
                disabled={deciding}
              >
                <Text style={styles.denyBtnText}>Deny</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.requestBtn, styles.approveBtn]}
                onPress={handleApprove}
                disabled={deciding}
              >
                <Text style={styles.approveBtnText}>Approve</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Initiator sees a status banner while waiting */}
        {isPending && isInitiator && (
          <View style={styles.infoBanner}>
            <Text style={styles.infoBannerText}>
              Waiting for {otherUserName} to accept · {initiatorMessageCount}/{MAX_PENDING_MESSAGES} messages sent
            </Text>
          </View>
        )}

        {/* Frozen banner once declined, shown to both sides */}
        {isDenied && (
          <View style={[styles.infoBanner, styles.deniedBanner]}>
            <Text style={styles.deniedBannerText}>
              {isInitiator
                ? `${otherUserName} declined this conversation. You can no longer send messages here.`
                : 'You declined this conversation.'}
            </Text>
          </View>
        )}

        {messages.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>👋</Text>
            <Text style={styles.emptyTitle}>Start the conversation</Text>
            <Text style={styles.emptySub}>Say hi to {otherUserName}!</Text>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messageList}
          />
        )}

        {/* Input bar */}
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, inputDisabled && styles.inputDisabled]}
            value={text}
            onChangeText={setText}
            placeholder={
              inputDisabled
                ? 'This conversation is frozen'
                : initiatorHitLimit
                ? 'Waiting for approval...'
                : 'Message...'
            }
            placeholderTextColor="#999"
            multiline
            maxLength={1000}
            editable={!inputDisabled}
          />
          <TouchableOpacity
            style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
            onPress={sendMessage}
            disabled={!canSend}
          >
            <Text style={styles.sendBtnText}>↑</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ui settings
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F7FA' },
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  messageList: { padding: 16, paddingBottom: 8 },

  bubble: {
    maxWidth: '75%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginBottom: 8,
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: '#0066FF',
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: '#E8ECF0',
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  textMine: { color: '#fff' },
  textTheirs: { color: '#1A1A2E' },
  timestamp: { fontSize: 10, marginTop: 3 },
  timestampMine: { color: 'rgba(255,255,255,0.6)', textAlign: 'right' },
  timestampTheirs: { color: '#999' },

  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#1A1A2E' },
  emptySub: { fontSize: 14, color: '#999', marginTop: 4 },

  // message-request banner (shown to the receiver)
  requestBanner: {
    backgroundColor: '#FFF3CD',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0E0A8',
  },
  requestBannerText: { fontSize: 13, color: '#856404', marginBottom: 10, lineHeight: 18 },
  requestBtnRow: { flexDirection: 'row', gap: 10 },
  requestBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  denyBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#FF3B30' },
  denyBtnText: { color: '#FF3B30', fontWeight: '700', fontSize: 13 },
  approveBtn: { backgroundColor: '#34C759' },
  approveBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  // status banner (shown to the initiator while pending, or to anyone once denied)
  infoBanner: {
    backgroundColor: '#F0F4FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#D0DCFF',
  },
  infoBannerText: { fontSize: 12, color: '#0066FF', fontWeight: '600', textAlign: 'center' },
  deniedBanner: { backgroundColor: '#FFF0F0', borderBottomColor: '#FFD0D0' },
  deniedBannerText: { fontSize: 12, color: '#FF3B30', fontWeight: '600', textAlign: 'center' },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
    backgroundColor: '#fff',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 15,
    color: '#1A1A2E',
    maxHeight: 100,
    backgroundColor: '#F5F7FA',
  },
  inputDisabled: { backgroundColor: '#EEE', color: '#999' },
  sendBtn: {
    marginLeft: 8,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: { backgroundColor: '#C5D5F5' },
  sendBtnText: { color: '#fff', fontSize: 18, fontWeight: '700' },
});