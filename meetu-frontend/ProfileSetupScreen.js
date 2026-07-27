import React, { useState } from 'react';
import {
  StyleSheet, View, Text, TextInput, TouchableOpacity,
  ScrollView, Alert, SafeAreaView
} from 'react-native';
import axios from 'axios';
import { BACKEND_URL } from './config';
import { authHeaders } from './authHeaders';

// hardcoded nus data here so the data stays consistent for easier score based matchmaking
const FACULTIES = [
  'Computing', 'Business', 'Engineering', 'Science',
  'Arts & Social Sciences', 'Law', 'Medicine', 'Dentistry',
  'Nursing', 'Design & Engineering', 'Music', 'Public Policy',
];

// these lists can be edited easily in the event more degrees appear
const DEGREES_BY_FACULTY = {
  'Computing': ['Computer Science', 'Information Systems', 'Computer Engineering', 'Business Analytics'],
  'Business': ['BBA', 'Accountancy', 'Business Analytics'],
  'Engineering': ['Civil Engineering', 'Electrical Engineering', 'Mechanical Engineering', 'Chemical Engineering', 'Industrial & Systems Engineering'],
  'Science': ['Data Science', 'Mathematics', 'Physics', 'Chemistry', 'Life Sciences'],
  'Arts & Social Sciences': ['Economics', 'Psychology', 'Sociology', 'Political Science', 'Philosophy', 'History', 'English'],
  'Law': ['LLB', 'LLM'],
  'Medicine': ['MBBS'],
  'Dentistry': ['BDS'],
  'Nursing': ['BN'],
  'Design & Engineering': ['Product Design', 'Architecture'],
  'Music': ['BMus'],
  'Public Policy': ['MPP'],
};

// both hobbies and interests intentionally hardcoded for the sake of limiting the complexity of the project, can add more in the future
const HOBBIES = [
  'Gaming', 'Sports', 'Cooking', 'Reading', 'Music',
  'Art', 'Photography', 'Travel', 'Fitness', 'Dancing',
  'Hiking', 'Volunteering',
];

const INTERESTS = [
  'AI', 'Startups', 'Finance', 'Politics', 'Science',
  'Technology', 'Design', 'Marketing', 'Law', 'Medicine',
  'Environment', 'Culture',
];

const YEARS = [1, 2, 3, 4];

// reusable button selector component
// a row of tappable chips, where tapping toggles selection on/off
function ChipSelector({ options, selected, onToggle, max }) {
  return (
    <View style={styles.chipContainer}>
      {options.map(option => {
        const isSelected = selected.includes(option);
        const isDisabled = !isSelected && max && selected.length >= max;
        return (
          <TouchableOpacity
            key={option}
            style={[styles.chip, isSelected && styles.chipSelected, isDisabled && styles.chipDisabled]}
            onPress={() => !isDisabled && onToggle(option)}
          >
            <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>
              {option}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// main screen
export default function ProfileSetupScreen({ navigation, route }) {
  const userId = route.params?.userId;
  const existingProfile = route.params?.existingProfile; // passed when editing
  const isEditing = !!existingProfile; // true = editing, false = first time setup

  const [step, setStep] = useState(1);

  // step 1: pre-fill with existing data if editing
  const [username, setUsername] = useState(existingProfile?.username || '');
  const [bio, setBio] = useState(existingProfile?.bio || '');
  const [age, setAge] = useState(existingProfile?.age?.toString() || '');
  const [faculty, setFaculty] = useState(existingProfile?.faculty || '');
  const [degree, setDegree] = useState(existingProfile?.degree || '');
  const [year, setYear] = useState(existingProfile?.year || '');

  // step 2
  const [hobbies, setHobbies] = useState(existingProfile?.hobbies || []);
  const [interests, setInterests] = useState(existingProfile?.interests || []);

  // step 3
  const [prefAgeMin, setPrefAgeMin] = useState(existingProfile?.prefAgeMin?.toString() || '18');
  const [prefAgeMax, setPrefAgeMax] = useState(existingProfile?.prefAgeMax?.toString() || '30');
  const [prefFaculty, setPrefFaculty] = useState(existingProfile?.prefFaculty || []);
  const [prefYear, setPrefYear] = useState(existingProfile?.prefYear || []);
  const [prefHobbies, setPrefHobbies] = useState(existingProfile?.prefHobbies || []);
  const [prefInterests, setPrefInterests] = useState(existingProfile?.prefInterests || []);
  const [lookingFor, setLookingFor] = useState(existingProfile?.lookingFor || '');

  const [loading, setLoading] = useState(false);

  // toggle a value in an array (for multi-select chips)
  const toggle = (setter, value) => {
    setter(prev =>
      prev.includes(value) ? prev.filter(v => v !== value) : [...prev, value]
    );
  };

  // validate step 1 before moving on
  const handleStep1Next = () => {
    if (!username.trim()) return Alert.alert('Required', 'Please enter a username.');
    if (!age || isNaN(age) || parseInt(age) < 16 || parseInt(age) > 99)
      return Alert.alert('Required', 'Please enter a valid age.');
    if (!faculty) return Alert.alert('Required', 'Please select a faculty.');
    if (!degree) return Alert.alert('Required', 'Please select a degree.');
    if (!year) return Alert.alert('Required', 'Please select your year.');
    setStep(2);
  };

  // validate step 2 before moving on
  const handleStep2Next = () => {
    if (hobbies.length === 0) return Alert.alert('Required', 'Please select at least one hobby.');
    if (interests.length === 0) return Alert.alert('Required', 'Please select at least one interest.');
    setStep(3);
  };

  // final submit, POST for new profile, PUT for editing existing
  const handleSubmit = async () => {
    setLoading(true);
    const payload = {
      userId,
      username: username.trim(),
      bio: bio.trim(),
      age: parseInt(age),
      faculty,
      degree,
      year: parseInt(year),
      hobbies,
      interests,
      prefAgeMin: parseInt(prefAgeMin),
      prefAgeMax: parseInt(prefAgeMax),
      prefFaculty,
      prefYear: prefYear.map(Number),
      prefHobbies,
      prefInterests,
      lookingFor: lookingFor || null,
    };

    try {
      if (isEditing) {
        // update existing profile
        await axios.put(`${BACKEND_URL}/api/profile/${userId}`, payload, { headers: await authHeaders() });
      } else {
        // create new profile
        await axios.post(`${BACKEND_URL}/api/profile`, payload, { headers: await authHeaders() });
      }
      // go back to main tabs, ProfileScreen will refresh via useFocusEffect
      navigation.replace('MainTabs', { userId });
    } catch (error) {
      console.error("Failed to save profile:", error);
      Alert.alert('Error', 'Could not save profile. Is the backend running?');
    } finally {
      setLoading(false);
    }
  };

  // profile set up split into multiple steps, which makes the ui cleaner and more intuitive for the user
  // step 1: user info
  if (step === 1) {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.stepLabel}>Step 1 of 3</Text>
          <Text style={styles.title}>{isEditing ? 'Edit your profile' : 'Tell us about yourself'}</Text>

          <Text style={styles.label}>Username</Text>
          <TextInput style={styles.input} placeholder="e.g. lu_anne" value={username} onChangeText={setUsername} autoCapitalize="none" />

          <Text style={styles.label}>Age</Text>
          <TextInput style={styles.input} placeholder="e.g. 20" value={age} onChangeText={setAge} keyboardType="numeric" />

          <Text style={styles.label}>Faculty</Text>
          <ChipSelector
            options={FACULTIES}
            selected={faculty ? [faculty] : []}
            onToggle={(val) => { setFaculty(prev => prev === val ? '' : val); setDegree(''); }}
            max={1}
          />

          {/* only show degrees once a faculty is selected, for a cleaner design */}
          {faculty ? (
            <>
              <Text style={styles.label}>Degree</Text>
              <ChipSelector
                options={DEGREES_BY_FACULTY[faculty] || []}
                selected={degree ? [degree] : []}
                onToggle={(val) => setDegree(prev => prev === val ? '' : val)}
                max={1}
              />
            </>
          ) : null}

          <Text style={styles.label}>Year of Study</Text>
          <ChipSelector
            options={YEARS}
            selected={year ? [year] : []}
            onToggle={(val) => setYear(prev => prev === val ? '' : val)}
            max={1}
          />

          <Text style={styles.label}>Bio <Text style={styles.optional}>(optional)</Text></Text>
          <TextInput
            style={[styles.input, styles.bioInput]}
            placeholder="Write a short bio about yourself..."
            value={bio}
            onChangeText={setBio}
            multiline
          />

          <TouchableOpacity style={styles.button} onPress={handleStep1Next}>
            <Text style={styles.buttonText}>Next →</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // step 2: user's hobbies and interests
  if (step === 2) {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.stepLabel}>Step 2 of 3</Text>
          <Text style={styles.title}>Your hobbies & interests</Text>

          <Text style={styles.label}>Hobbies <Text style={styles.optional}>(pick up to 5)</Text></Text>
          <ChipSelector options={HOBBIES} selected={hobbies} onToggle={(val) => toggle(setHobbies, val)} max={5} />

          <Text style={[styles.label, { marginTop: 24 }]}>Interests <Text style={styles.optional}>(pick up to 5)</Text></Text>
          <ChipSelector options={INTERESTS} selected={interests} onToggle={(val) => toggle(setInterests, val)} max={5} />

          <View style={styles.buttonRow}>
            <TouchableOpacity style={[styles.button, styles.backButton]} onPress={() => setStep(1)}>
              <Text style={styles.backButtonText}>← Back</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, { flex: 1 }]} onPress={handleStep2Next}>
              <Text style={styles.buttonText}>Next →</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // step 3: user's preferences, this serves as the basis for score based matchmaking
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.stepLabel}>Step 3 of 3</Text>
        <Text style={styles.title}>Who do you want to meet?</Text>
        <Text style={styles.subtitle}>These preferences help us match you with people you'll click with.</Text>

        <Text style={styles.label}>Preferred age range</Text>
        <View style={styles.rowInputs}>
          <TextInput
            style={[styles.input, styles.halfInput]}
            placeholder="Min (e.g. 18)"
            value={prefAgeMin}
            onChangeText={setPrefAgeMin}
            keyboardType="numeric"
          />
          <Text style={styles.rangeSeparator}>to</Text>
          <TextInput
            style={[styles.input, styles.halfInput]}
            placeholder="Max (e.g. 30)"
            value={prefAgeMax}
            onChangeText={setPrefAgeMax}
            keyboardType="numeric"
          />
        </View>

        <Text style={styles.label}>Preferred faculty <Text style={styles.optional}>(optional)</Text></Text>
        <ChipSelector options={FACULTIES} selected={prefFaculty} onToggle={(val) => toggle(setPrefFaculty, val)} />

        <Text style={[styles.label, { marginTop: 24 }]}>Preferred year <Text style={styles.optional}>(optional)</Text></Text>
        <ChipSelector options={YEARS} selected={prefYear} onToggle={(val) => toggle(setPrefYear, val)} />

        <Text style={[styles.label, { marginTop: 24 }]}>Preferred hobbies <Text style={styles.optional}>(optional)</Text></Text>
        <ChipSelector options={HOBBIES} selected={prefHobbies} onToggle={(val) => toggle(setPrefHobbies, val)} />

        <Text style={[styles.label, { marginTop: 24 }]}>Preferred interests <Text style={styles.optional}>(optional)</Text></Text>
        <ChipSelector options={INTERESTS} selected={prefInterests} onToggle={(val) => toggle(setPrefInterests, val)} />

        <Text style={[styles.label, { marginTop: 24 }]}>Looking for <Text style={styles.optional}>(optional)</Text></Text>
        <View style={styles.chipContainer}>
          {['1 person', 'Group of 3', 'Group of 4', 'Group of 5+'].map(opt => (
            <TouchableOpacity
              key={opt}
              style={[styles.chip, lookingFor === opt && styles.chipSelected]}
              onPress={() => setLookingFor(prev => prev === opt ? '' : opt)}
            >
              <Text style={[styles.chipText, lookingFor === opt && styles.chipTextSelected]}>{opt}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.buttonRow}>
          <TouchableOpacity style={[styles.button, styles.backButton]} onPress={() => setStep(2)}>
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.button, { flex: 1 }]} onPress={handleSubmit} disabled={loading}>
            <Text style={styles.buttonText}>{loading ? 'Saving...' : 'Done ✓'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ui for profile set up screen, went with the same minimalist vibe
const styles = StyleSheet.create({
  container: { flex: 1, 
    backgroundColor: '#F5F7FA' 
  },
  scroll: { 
    padding: 24, 
    paddingBottom: 48 
  },
  stepLabel: { 
    fontSize: 13, 
    color: '#999', 
    marginBottom: 4 
  },
  title: { 
    fontSize: 26, 
    fontWeight: 'bold', 
    color: '#1A1A2E', marginBottom: 6 },
  subtitle: { 
    fontSize: 14, 
    color: '#666', 
    marginBottom: 24 
  },
  label: { 
    fontSize: 15, 
    fontWeight: '600', 
    color: '#333', 
    marginTop: 20, 
    marginBottom: 8 
  },
  optional: { 
    fontWeight: '400', 
    color: '#999' },
  input: {
    borderWidth: 1, 
    borderColor: '#DDD', 
    borderRadius: 8,
    padding: 12, 
    fontSize: 15, 
    backgroundColor: '#fff', 
    marginBottom: 4,
  },
  bioInput: { 
    height: 80, 
    textAlignVertical: 'top' 
  },
  halfInput: { 
    flex: 1 
  },
  rowInputs: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 8 
  },
  rangeSeparator: { 
    color: '#666', 
    fontSize: 15, 
    marginHorizontal: 4 
  },
  chipContainer: { 
    flexDirection: 'row', 
    flexWrap: 'wrap', 
    gap: 8 
  },
  chip: {
    paddingHorizontal: 14, 
    paddingVertical: 8,
    borderRadius: 20, 
    borderWidth: 1, 
    borderColor: '#DDD', 
    backgroundColor: '#fff',
  },
  chipSelected: { 
    backgroundColor: '#0066FF', 
    borderColor: '#0066FF' },
  chipDisabled: { 
    opacity: 0.4 
  },
  chipText: { 
    fontSize: 13, 
    color: '#333' 
  },
  chipTextSelected: { 
    color: '#fff', 
    fontWeight: '600' },
  button: {
    backgroundColor: '#0066FF', 
    padding: 16, 
    borderRadius: 12,
    alignItems: 'center', 
    marginTop: 32,
  },
  buttonText: { 
    color: '#fff', 
    fontSize: 16, 
    fontWeight: '600' 
  },
  backButton: { 
    backgroundColor: '#F0F0F0', 
    marginRight: 12, 
    flex: 0.4 
  },
  backButtonText: { 
    color: '#333', 
    fontSize: 16, 
    fontWeight: '600' 
  },
  buttonRow: { 
    flexDirection: 'row', 
    alignItems: 'center' 
  },
});
