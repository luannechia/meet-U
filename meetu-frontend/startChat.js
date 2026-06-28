import { supabase } from './supabase';

/**
 * open/create a direct conversation (like DM) between currentUserId and otherUserId,
 * then navigates to the ChatRoom screen
 *
 * @param {object} params
 * @param {string} params.currentUserId  - logged in user's userID
 * @param {string} params.otherUserId    - the other person's userID
 * @param {string} [params.otherUserName] - display name (shown in the chat header)
 * @param {string} [params.pinId]        - optional: link chat to a map pin if user started chat through the pin
 * @param {object} params.navigation     - React Navigation navigation object
 */
export async function startChat({ currentUserId, otherUserId, otherUserName = 'User', pinId = null, navigation }) {
  const [user1_id, user2_id] =
    currentUserId < otherUserId
      ? [currentUserId, otherUserId]
      : [otherUserId, currentUserId];

  // try to find an existing conversation first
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
    // reuse the existing thread if exists
    conversationId = existing.id;
  } else {
    // create a new conversation if doesn't exist in db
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