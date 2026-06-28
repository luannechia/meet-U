import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View, Alert } from 'react-native';
import { supabase } from './supabase';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';

WebBrowser.maybeCompleteAuthSession();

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

  // google sign in
  
  // note that this is quite buggy and there is often a navigation error.. need to fix in m3
  // opens a browser popup where the user logs in with their google account
  // google redirects back to supabase and then gives us a session
  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      // tried to haardcode the Expo proxy redirect URL to avoid localhost issues on physical devices but this is not working either :(
      const redirectUrl = 'https://auth.expo.io/@luanne67/meetu-frontend';

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true, // we manually open the browser below
        },
      });

      if (error) throw error;

      // open the Google login page in a browser
      console.log('Opening URL:', data.url);
      console.log('Redirect URL:', redirectUrl);
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);

      console.log('Auth result:', JSON.stringify(result));
      if (result.type === 'success') {
        // extract the session tokens from the redirect URL
        const url = result.url;
        const params = new URLSearchParams(url.split('#')[1]);
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');

        if (accessToken) {
          // set the session in supabase using the tokens from Google
          const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (sessionError) throw sessionError;
          onLoginSuccess(sessionData.user.id);
        }
      }
    } catch (error) {
      console.error('Google sign-in error:', error);
      Alert.alert('Google Sign-In Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>MeetU</Text>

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

      {/* Divider */}
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or</Text>
        <View style={styles.dividerLine} />
      </View>

      {/* Google Sign-In Button */}
      <TouchableOpacity style={styles.googleButton} onPress={handleGoogleSignIn} disabled={loading}>
        <Text style={styles.googleButtonText}>Continue with Google</Text>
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
    marginBottom: 40, 
    color: '#333' 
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
    adding: 15, 
    borderRadius: 8, 
    alignItems: 'center', 
    marginTop: 10 
  },
  buttonText: { 
    color: '#fff', 
    fontSize: 16, 
    fontWeight: 'bold' 
  },
  dividerRow: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    marginVertical: 20 
  },
  dividerLine: { 
    flex: 1, 
    height: 1, 
    backgroundColor: '#EEE' 
  },
  dividerText: { 
    marginHorizontal: 10, 
    color: '#999', 
    fontSize: 14 
  },
  googleButton: {
    borderWidth: 1, 
    borderColor: '#DDD', 
    padding: 15, 
    borderRadius: 8,
    alignItems: 'center', 
    backgroundColor: '#fff',
  },
  googleButtonText: { 
    color: '#333', 
    fontSize: 16, 
    fontWeight: '600' 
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
