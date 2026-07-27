import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View, Alert } from 'react-native';
import { supabase } from './supabase';

export default function LoginScreen({ onLoginSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  // handle user login
  const handleLogin = async () => {
    if (!email.trim()) {
      Alert.alert('Login Error', 'Please enter your email.');
      return;
    }
    if (!password.trim()) {
      Alert.alert('Login Error', 'Please enter a password.');
      return;
    }

    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);

    if (error) {
      Alert.alert('Login Error', error.message);
    } else {
      // passes the userId directly from the login response (this is the most reliable, prev was using token which prone to bugs)
      onLoginSuccess(data.user.id);
    }
  };

  // user sign up handling
  const handleSignUp = async () => {
    // validate fields before calling supabase
    if (!email.trim()) {
      Alert.alert('Sign Up Error', 'Please enter your email.');
      return;
    }
    if (!password.trim()) {
      Alert.alert('Sign Up Error', 'Please enter a password.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Sign Up Error', 'Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signUp({ email, password });
    setLoading(false);

    if (error) {
      Alert.alert('Sign Up Error', error.message);
    } else {
      Alert.alert('Success!', 'Check your email for the confirmation link.');
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>MeetU</Text>
      <Text style={styles.slogan}>nice to meetU</Text>

      <TextInput
        style={styles.input}
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Loading...' : 'Login'}</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.signUpButton} onPress={handleSignUp} disabled={loading}>
        <Text style={styles.signUpText}>Don't have an account? Sign Up</Text>
      </TouchableOpacity>
    </View>
  );
}

// ui settings

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    justifyContent: 'center', 
    padding: 20, 
    backgroundColor: '#fff' 
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 4,
    color: '#333'
  },
  slogan: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 40,
    color: '#999',
  },
  input: {
    borderWidth: 1, 
    borderColor: '#ccc', 
    padding: 15, 
    borderRadius: 8, 
    marginBottom: 15, 
    fontSize: 16 
  },
  button: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold'
  },
  signUpButton: {
    alignItems: 'center', 
    marginTop: 20 
  },
  signUpText: { 
    color: '#007AFF', 
    fontSize: 14 
  },
});
