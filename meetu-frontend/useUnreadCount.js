import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabase';

/**
 * counts how many conversations have an unread message for this user, meaning
 * the latest message in that thread was sent by the other person and is
 * newer than this user's own last_read_at for that conversation.
 *
 * used to drive the badge number on the Chats tab icon.
 */
export function useUnreadCount(userId) {
  const [count, setCount] = useState(0);

  const computeCount = useCallback(async () => {
    if (!userId) return;

    const { data: conversations, error } = await supabase
      .from('conversations')
      .select('id, user1_id, user2_id, user1_last_read_at, user2_last_read_at')
      .or(`user1_id.eq.${userId},user2_id.eq.${userId}`);

    if (error || !conversations) {
      console.error('Failed to compute unread count:', error?.message);
      return;
    }

    const results = await Promise.all(
      conversations.map(async (conv) => {
        const myLastRead = conv.user1_id === userId ? conv.user1_last_read_at : conv.user2_last_read_at;

        const { data: lastMsg } = await supabase
          .from('messages')
          .select('created_at, sender_id')
          .eq('conversation_id', conv.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!lastMsg || lastMsg.sender_id === userId) return false; // no messages yet, or I sent the last one
        if (!myLastRead) return true; // never opened this thread, and they've sent something
        return new Date(lastMsg.created_at) > new Date(myLastRead);
      })
    );

    setCount(results.filter(Boolean).length);
  }, [userId]);

  useEffect(() => {
    computeCount();
  }, [computeCount]);

  // recompute whenever a new message arrives anywhere, or a conversation's
  // read/status columns change (covers the "I just read this" case too)
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`unread-badge:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        computeCount();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations' }, () => {
        computeCount();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, computeCount]);

  return count;
}