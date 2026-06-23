import { supabase } from './supabase';

/**
 * Opens (or creates) a 1-to-1 conversation between currentUserId and otherUserId,
 * then navigates to the ChatRoom screen.
 *
 * @param {object} params
 * @param {string} params.currentUserId  - logged-in user's UUID
 * @param {string} params.otherUserId    - the other person's UUID
 * @param {string} [params.otherUserName] - display name (shown in the chat header)
 * @param {string} [params.pinId]        - optional: link chat to a map pin
 * @param {object} params.navigation     - React Navigation navigation object
 */
export async function startChat({ currentUserId, otherUserId, otherUserName = 'User', pinId = null, navigation }) {
  // Canonical ordering: smaller UUID is always user1 — keeps the unique constraint consistent
  const [user1_id, user2_id] =
    currentUserId < otherUserId
      ? [currentUserId, otherUserId]
      : [otherUserId, currentUserId];

  // Try to find an existing conversation first
  let { data: existing, error: fetchError } = await supabase
    .from('conversations')
    .select('id')
    .eq('user1_id', user1_id)
    .eq('user2_id', user2_id)
    .maybeSingle();

  if (fetchError) {
    console.error('startChat fetch error:', fetchError.message);
    return;
  }

  let conversationId;

  if (existing) {
    // Reuse the existing thread
    conversationId = existing.id;
  } else {
    // Create a new conversation
    const { data: created, error: insertError } = await supabase
      .from('conversations')
      .insert({ user1_id, user2_id, pin_id: pinId })
      .select('id')
      .single();

    if (insertError) {
      console.error('startChat insert error:', insertError.message);
      return;
    }
    conversationId = created.id;
  }

  navigation.navigate('ChatRoom', {
    conversationId,
    otherUserName,
    currentUserId,
  });
}