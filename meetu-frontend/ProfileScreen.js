import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet, View, Text, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, SafeAreaView, Modal, TextInput, Image,
  Keyboard, TouchableWithoutFeedback,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { supabase } from './supabase';
import { BACKEND_URL } from './config';
import { authHeaders } from './authHeaders';
import { getTagInfo } from './eventTags';
import PointsBadge from './PointsBadge';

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

// a single row in the hosting/attending lists: tag colour dot, title, date,
// with a muted "Past" label once the event's scheduled time has gone by.
// tappable (onPress) for rows that open the check-in modal; a statusLabel
// (e.g. "Checked in") replaces that interaction once it's no longer needed
function EventRow({ event, onPress, statusLabel }) {
  const tagInfo = getTagInfo(event.tag);
  const isPast = event.eventTime ? new Date(event.eventTime) < new Date() : false;
  const Wrapper = onPress ? TouchableOpacity : View;
  return (
    <Wrapper style={styles.eventRow} onPress={onPress}>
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
      {statusLabel ? <Text style={styles.eventStatusLabel}>{statusLabel}</Text> : null}
    </Wrapper>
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

// getRowProps(event) returns { onPress, statusLabel } for that row, which lets
// Hosting and Attending wire up different tap behaviour for the same list UI
function EventListSection({ title, events, emptyText, getRowProps }) {
  return (
    <View style={[styles.card, styles.sectionSpacing]}>
      <Text style={styles.sectionLabel}>{title}</Text>
      {events.length === 0 ? (
        <Text style={styles.emptyText}>{emptyText}</Text>
      ) : (
        sortEvents(events).map(event => (
          <EventRow key={event.id} event={event} {...(getRowProps ? getRowProps(event) : {})} />
        ))
      )}
    </View>
  );
}

export default function ProfileScreen({ userId }) {
  const navigation = useNavigation();
  const [profile, setProfile] = useState(null);
  const [eventsData, setEventsData] = useState({ hosted: [], attending: [] });
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  // check-in modal state: shared between the host ("view code") and
  // attendee ("enter code") flows, switched on via checkInMode
  const [checkInModalVisible, setCheckInModalVisible] = useState(false);
  const [checkInMode, setCheckInMode] = useState(null); // 'host' | 'attendee'
  const [checkInEvent, setCheckInEvent] = useState(null);
  const [hostCode, setHostCode] = useState(null);
  const [hostCodeLoading, setHostCodeLoading] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [checkInSubmitting, setCheckInSubmitting] = useState(false);

  // new-post modal state
  const [postModalVisible, setPostModalVisible] = useState(false);
  const [postImageUri, setPostImageUri] = useState(null); // local uri, shown as a preview before upload
  const [postCaption, setPostCaption] = useState('');
  const [postEventId, setPostEventId] = useState(null);
  const [posting, setPosting] = useState(false);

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
      const authHeadersValue = await authHeaders();
      const [profileRes, eventsRes, postsRes] = await Promise.all([
        axios.get(`${BACKEND_URL}/api/profile/${userId}`, { headers: authHeadersValue }),
        // events and posts are extra info on top of the profile, so if either
        // fails, fall back to empty rather than blocking the whole page
        axios.get(`${BACKEND_URL}/api/profile/events`, { headers: authHeadersValue })
          .catch(() => ({ data: { hosted: [], attending: [] } })),
        axios.get(`${BACKEND_URL}/api/posts/mine`, { headers: authHeadersValue })
          .catch(() => ({ data: [] })),
      ]);
      setProfile(profileRes.data);
      setEventsData(eventsRes.data);
      setPosts(postsRes.data);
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

  // host taps a hosting row: fetch (or generate) the code to show them
  const openHostCheckIn = async (event) => {
    setCheckInMode('host');
    setCheckInEvent(event);
    setHostCode(null);
    setCheckInModalVisible(true);
    setHostCodeLoading(true);
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/pins/${event.id}/checkin-code`, {}, { headers: await authHeaders() }
      );
      setHostCode(response.data.code);
    } catch (error) {
      console.error('Failed to get check-in code:', error);
      Alert.alert('Error', 'Could not load the check-in code.');
      setCheckInModalVisible(false);
    } finally {
      setHostCodeLoading(false);
    }
  };

  // merges an approve/deny/remove response into local state and drops the
  // acted-on person from whichever list they were shown in (the backend
  // doesn't return pendingRequestProfiles/attendeeProfiles, so we keep the
  // existing resolved usernames and just filter out the one just handled)
  const applyHostedEventUpdate = (updatedEvent, actedOnUserId) => {
    const merged = {
      ...updatedEvent,
      pendingRequestProfiles: (checkInEvent?.pendingRequestProfiles || []).filter(p => p.userId !== actedOnUserId),
      attendeeProfiles: (checkInEvent?.attendeeProfiles || []).filter(p => p.userId !== actedOnUserId),
    };
    setCheckInEvent(merged);
    setEventsData(prev => ({
      ...prev,
      hosted: prev.hosted.map(e => (e.id === merged.id ? merged : e)),
    }));
  };

  const handleApproveRequest = async (requesterId) => {
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/pins/${checkInEvent.id}/approve`,
        { requesterId },
        { headers: await authHeaders() }
      );
      applyHostedEventUpdate(response.data, requesterId);
    } catch (error) {
      Alert.alert('Error', error.response?.data?.error || 'Could not approve request.');
    }
  };

  const handleDenyRequest = async (requesterId) => {
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/pins/${checkInEvent.id}/deny`,
        { requesterId },
        { headers: await authHeaders() }
      );
      applyHostedEventUpdate(response.data, requesterId);
    } catch (error) {
      Alert.alert('Error', error.response?.data?.error || 'Could not deny request.');
    }
  };

  const handleRemoveAttendee = (targetUserId, username) => {
    Alert.alert(
      'Remove attendee',
      `Remove ${username} from this event? This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await axios.post(
                `${BACKEND_URL}/api/pins/${checkInEvent.id}/remove-attendee`,
                { userId: targetUserId },
                { headers: await authHeaders() }
              );
              applyHostedEventUpdate(response.data, targetUserId);
            } catch (error) {
              Alert.alert('Error', error.response?.data?.error || 'Could not remove attendee.');
            }
          },
        },
      ]
    );
  };

  // attendee taps an attending row that hasn't been checked into yet
  const openAttendeeCheckIn = (event) => {
    setCheckInMode('attendee');
    setCheckInEvent(event);
    setCodeInput('');
    setCheckInModalVisible(true);
  };

  const handleSubmitCode = async () => {
    if (!codeInput.trim()) {
      Alert.alert('Error', 'Enter the code the host gave you.');
      return;
    }
    setCheckInSubmitting(true);
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/pins/${checkInEvent.id}/checkin`,
        { code: codeInput.trim() },
        { headers: await authHeaders() }
      );
      const { pointsAwarded, event: updatedEvent } = response.data;
      setEventsData(prev => ({
        ...prev,
        attending: prev.attending.map(e => (e.id === updatedEvent.id ? updatedEvent : e)),
      }));
      setProfile(prev => ({ ...prev, points: (prev.points ?? 0) + pointsAwarded }));
      setCheckInModalVisible(false);
      Alert.alert('Checked in!', `You earned ${pointsAwarded} points.`);
    } catch (error) {
      const msg = error.response?.data?.error || 'Could not check in.';
      Alert.alert('Error', msg);
    } finally {
      setCheckInSubmitting(false);
    }
  };

  // opens the new-post modal with a clean slate
  const openNewPostModal = () => {
    setPostImageUri(null);
    setPostCaption('');
    setPostEventId(null);
    setPostModalVisible(true);
  };

  // just picks a local image for preview, doesn't upload until the user
  // actually submits the post — avoids uploading images someone backs out of
  const pickPostImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'MeetU needs access to your photos to create a post.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!result.canceled) {
      setPostImageUri(result.assets[0].uri);
    }
  };

  // uploads the picked image to Supabase Storage, then saves the post via
  // the backend with only the resulting public URL, same pattern the app
  // already uses for avatar uploads
  const handleSubmitPost = async () => {
    if (!postImageUri) {
      Alert.alert('Error', 'Please choose a photo first.');
      return;
    }
    setPosting(true);
    try {
      const fileExt = (postImageUri.split('.').pop() || 'jpg').split('?')[0];
      const fileName = `${userId}-${Date.now()}.${fileExt}`;
      const contentType = fileExt === 'png' ? 'image/png' : 'image/jpeg';

      // fetch(uri).blob() on a local photo gives react native a blob with the
      // right content type but zero real bytes, so read the file's actual
      // bytes through expo's own File class and hand supabase that instead
      const arrayBuffer = await new File(postImageUri).arrayBuffer();

      const { error: uploadError } = await supabase.storage
        .from('post-images')
        .upload(fileName, arrayBuffer, { contentType });
      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage.from('post-images').getPublicUrl(fileName);

      const postResponse = await axios.post(
        `${BACKEND_URL}/api/posts`,
        {
          imageUrl: publicUrlData.publicUrl,
          caption: postCaption.trim() || null,
          eventId: postEventId,
        },
        { headers: await authHeaders() }
      );
      setPosts(prev => [postResponse.data, ...prev]);
      setPostModalVisible(false);
    } catch (error) {
      console.error('Failed to create post:', error);
      Alert.alert('Error', error.response?.data?.error || 'Could not create post.');
    } finally {
      setPosting(false);
    }
  };

  const handleDeletePost = (postId) => {
    Alert.alert(
      'Delete post',
      "Delete this post? This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await axios.delete(`${BACKEND_URL}/api/posts/${postId}`, { headers: await authHeaders() });
              setPosts(prev => prev.filter(p => p.id !== postId));
            } catch (error) {
              Alert.alert('Error', 'Could not delete post.');
            }
          },
        },
      ]
    );
  };

  // events the user could tag a post with — anything they've hosted or attended
  const taggableEvents = [...eventsData.hosted, ...eventsData.attending];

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
          <View style={styles.pointsBadgeWrap}>
            <PointsBadge points={profile.points} />
          </View>

          {/* stat counts also show how active the user has been */}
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
          getRowProps={(event) => ({ onPress: () => openHostCheckIn(event) })}
        />

        <EventListSection
          title="Attending"
          events={eventsData.attending}
          emptyText="You haven't joined any events yet."
          getRowProps={(event) => (
            event.hasCheckedIn
              ? { statusLabel: 'Checked in' }
              : { onPress: () => openAttendeeCheckIn(event) }
          )}
        />

        {/* Posts: photos + captions shared from events the user hosted or attended */}
        <View style={[styles.card, styles.sectionSpacing]}>
          <View style={styles.postsHeader}>
            <Text style={[styles.sectionLabel, styles.postsHeaderLabel]}>Posts</Text>
            <TouchableOpacity onPress={openNewPostModal}>
              <Text style={styles.newPostLink}>+ New Post</Text>
            </TouchableOpacity>
          </View>

          {posts.length === 0 ? (
            <View style={styles.comingSoonBox}>
              <Text style={styles.comingSoonText}>Share a photo from an event you hosted or attended.</Text>
            </View>
          ) : (
            <View style={styles.postsGrid}>
              {posts.map(post => (
                <TouchableOpacity
                  key={post.id}
                  style={styles.postTile}
                  onLongPress={() => handleDeletePost(post.id)}
                  activeOpacity={0.85}
                >
                  <Image source={{ uri: post.imageUrl }} style={styles.postImage} />
                  {post.eventTitle ? (
                    <View style={styles.postEventTag}>
                      <Text style={styles.postEventTagText} numberOfLines={1}>{post.eventTitle}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>
          )}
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

      {/* check-in modal: host sees the code to read out, attendee enters it */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={checkInModalVisible}
        onRequestClose={() => setCheckInModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {checkInMode === 'host' ? (
              <>
                <Text style={styles.modalTitle}>Check-in code</Text>
                <Text style={styles.modalSubtitle}>{checkInEvent?.title}</Text>
                {hostCodeLoading ? (
                  <ActivityIndicator size="small" color="#0066FF" style={styles.codeDisplaySpacing} />
                ) : (
                  <Text style={styles.codeDisplay}>{hostCode}</Text>
                )}
                <Text style={styles.modalHint}>
                  Share this code with attendees in person, everyone who checks in earns 100 points, and so do you, once the first person does.
                </Text>

                {checkInEvent?.pendingRequestProfiles?.length > 0 && (
                  <View style={styles.pendingSection}>
                    <Text style={styles.pendingSectionTitle}>Pending requests</Text>
                    {checkInEvent.pendingRequestProfiles.map(requester => (
                      <View key={requester.userId} style={styles.pendingRow}>
                        <Text style={styles.pendingUsername} numberOfLines={1}>{requester.username}</Text>
                        <View style={styles.pendingActions}>
                          <TouchableOpacity style={styles.denyBtn} onPress={() => handleDenyRequest(requester.userId)}>
                            <Text style={styles.denyBtnText}>Deny</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.approveBtn} onPress={() => handleApproveRequest(requester.userId)}>
                            <Text style={styles.approveBtnText}>Approve</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {checkInEvent?.attendeeProfiles?.length > 0 && (
                  <View style={styles.pendingSection}>
                    <Text style={styles.pendingSectionTitle}>Attendees</Text>
                    {checkInEvent.attendeeProfiles.map(attendee => (
                      <View key={attendee.userId} style={styles.pendingRow}>
                        <Text style={styles.pendingUsername} numberOfLines={1}>{attendee.username}</Text>
                        <TouchableOpacity
                          style={styles.denyBtn}
                          onPress={() => handleRemoveAttendee(attendee.userId, attendee.username)}
                        >
                          <Text style={styles.denyBtnText}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                <TouchableOpacity style={styles.cancelBtn} onPress={() => setCheckInModalVisible(false)}>
                  <Text style={styles.cancelBtnText}>Close</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>Enter check-in code</Text>
                <Text style={styles.modalSubtitle}>{checkInEvent?.title}</Text>
                <TextInput
                  style={styles.codeInput}
                  placeholder="6-digit code"
                  value={codeInput}
                  onChangeText={setCodeInput}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholderTextColor="#999"
                  autoFocus
                />
                <View style={styles.btnRow}>
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setCheckInModalVisible(false)}>
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.confirmBtn, checkInSubmitting && styles.confirmBtnDisabled]}
                    onPress={handleSubmitCode}
                    disabled={checkInSubmitting}
                  >
                    <Text style={styles.confirmBtnText}>{checkInSubmitting ? 'Checking in...' : 'Check in'}</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* new-post modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={postModalVisible}
        onRequestClose={() => setPostModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>New Post</Text>

            <TouchableOpacity style={styles.imagePickerBox} onPress={pickPostImage}>
              {postImageUri ? (
                <Image source={{ uri: postImageUri }} style={styles.imagePickerPreview} />
              ) : (
                <Text style={styles.imagePickerText}>Tap to choose a photo</Text>
              )}
            </TouchableOpacity>

            <Text style={styles.fieldLabelSmall}>Caption <Text style={styles.optionalLabel}>(optional)</Text></Text>
            <TextInput
              style={styles.captionInput}
              placeholder="Say something about this outing..."
              value={postCaption}
              onChangeText={(t) => setPostCaption(t.slice(0, 200))}
              multiline
              placeholderTextColor="#999"
            />

            {taggableEvents.length > 0 && (
              <>
                <Text style={styles.fieldLabelSmall}>Tag an event <Text style={styles.optionalLabel}>(optional)</Text></Text>
                <View style={styles.eventTagPickerRow}>
                  <TouchableOpacity
                    style={[styles.eventTagChip, postEventId === null && styles.eventTagChipSelected]}
                    onPress={() => setPostEventId(null)}
                  >
                    <Text style={[styles.eventTagChipText, postEventId === null && styles.eventTagChipTextSelected]}>
                      None
                    </Text>
                  </TouchableOpacity>
                  {taggableEvents.map(event => {
                    const selected = postEventId === event.id;
                    return (
                      <TouchableOpacity
                        key={event.id}
                        style={[styles.eventTagChip, selected && styles.eventTagChipSelected]}
                        onPress={() => setPostEventId(event.id)}
                      >
                        <Text
                          style={[styles.eventTagChipText, selected && styles.eventTagChipTextSelected]}
                          numberOfLines={1}
                        >
                          {event.title}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setPostModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, posting && styles.confirmBtnDisabled]}
                onPress={handleSubmitPost}
                disabled={posting}
              >
                <Text style={styles.confirmBtnText}>{posting ? 'Posting...' : 'Post'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </TouchableWithoutFeedback>
      </Modal>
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
  pointsBadgeWrap: { marginTop: 4 },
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
  eventStatusLabel: { fontSize: 12, color: '#34C759', fontWeight: '600' },

  // posts
  postsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  postsHeaderLabel: { marginBottom: 0 },
  newPostLink: { fontSize: 13, color: '#0066FF', fontWeight: '700' },
  comingSoonBox: {
    borderWidth: 1, borderColor: '#E5E5E5', borderStyle: 'dashed', borderRadius: 12,
    paddingVertical: 24, alignItems: 'center', marginTop: 10,
  },
  comingSoonText: { fontSize: 13, color: '#999', textAlign: 'center', paddingHorizontal: 16 },
  postsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  postTile: {
    width: '48%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden',
    backgroundColor: '#F0F0F0', position: 'relative',
  },
  postImage: { width: '100%', height: '100%' },
  postEventTag: {
    position: 'absolute', bottom: 6, left: 6, right: 6,
    backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 4,
  },
  postEventTagText: { color: '#fff', fontSize: 11, fontWeight: '700' },

  // new-post modal
  imagePickerBox: {
    width: '100%', aspectRatio: 1, borderRadius: 12, borderWidth: 1.5,
    borderColor: '#DDD', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#F9F9F9', marginBottom: 16, overflow: 'hidden',
  },
  imagePickerPreview: { width: '100%', height: '100%' },
  imagePickerText: { color: '#999', fontSize: 14 },
  fieldLabelSmall: { fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 8, marginTop: 4 },
  optionalLabel: { fontWeight: '400', color: '#999' },
  captionInput: {
    borderWidth: 1, borderColor: '#DDD', borderRadius: 8, padding: 10, fontSize: 14,
    backgroundColor: '#F9F9F9', minHeight: 60, textAlignVertical: 'top', marginBottom: 16,
  },
  eventTagPickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  eventTagChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    borderWidth: 1, borderColor: '#DDD', backgroundColor: '#fff', maxWidth: 160,
  },
  eventTagChipSelected: { backgroundColor: '#0066FF', borderColor: '#0066FF' },
  eventTagChipText: { fontSize: 12, color: '#333', fontWeight: '500' },
  eventTagChipTextSelected: { color: '#fff', fontWeight: '700' },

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

  // check-in / new-post modal (shared shell)
  modalOverlay: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContent: {
    width: '88%', padding: 24, backgroundColor: '#fff', borderRadius: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2, shadowRadius: 8, elevation: 5,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#1A1A2E', marginBottom: 4, textAlign: 'center' },
  modalSubtitle: { fontSize: 14, color: '#999', marginBottom: 16, textAlign: 'center' },
  codeDisplay: {
    fontSize: 36, fontWeight: '800', color: '#0066FF', textAlign: 'center',
    letterSpacing: 6, marginBottom: 16,
  },
  codeDisplaySpacing: { marginBottom: 16 },
  modalHint: { fontSize: 13, color: '#999', textAlign: 'center', lineHeight: 18, marginBottom: 20 },

  // pending join requests, shown inside the host check-in modal
  pendingSection: { width: '100%', borderTopWidth: 1, borderTopColor: '#F0F0F0', paddingTop: 16, marginBottom: 16 },
  pendingSectionTitle: {
    fontSize: 12, fontWeight: '600', color: '#999', textTransform: 'uppercase',
    letterSpacing: 0.5, marginBottom: 10,
  },
  pendingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  pendingUsername: { flex: 1, fontSize: 14, fontWeight: '600', color: '#1A1A2E', marginRight: 8 },
  pendingActions: { flexDirection: 'row', gap: 8 },
  denyBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#FBE4DC' },
  denyBtnText: { color: '#D6603B', fontSize: 12, fontWeight: '600' },
  approveBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#E3F5EF' },
  approveBtnText: { color: '#0F8A6C', fontSize: 12, fontWeight: '600' },
  codeInput: {
    borderWidth: 1, borderColor: '#DDD', borderRadius: 8, padding: 12,
    fontSize: 20, fontWeight: '700', color: '#1A1A2E', backgroundColor: '#F9F9F9',
    textAlign: 'center', letterSpacing: 4, marginBottom: 16,
  },
  btnRow: { flexDirection: 'row', gap: 10 },
  cancelBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    backgroundColor: '#F0F0F0', alignItems: 'center',
  },
  cancelBtnText: { color: '#333', fontWeight: '600', fontSize: 14 },
  confirmBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    backgroundColor: '#0066FF', alignItems: 'center',
  },
  confirmBtnDisabled: { opacity: 0.6 },
  confirmBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});