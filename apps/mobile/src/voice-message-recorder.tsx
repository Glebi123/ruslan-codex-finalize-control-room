import { Audio } from 'expo-av';
import { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';

import { colors, radius } from './theme';

type VoiceMessageRecorderProps = {
  onSend: (uri: string, durationSeconds: number) => void;
  disabled?: boolean;
};

export function VoiceMessageRecorder({ onSend, disabled = false }: VoiceMessageRecorderProps) {
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);

  async function startRecording() {
    try {
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        console.warn('Audio permission not granted');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording: newRecording } = await Audio.Recording.createAsync({
        android: {
          extension: '.m4a',
          outputFormat: Audio.AndroidOutputFormat.MPEG_4,
          audioEncoder: Audio.AndroidAudioEncoder.AAC,
          sampleRate: 16000,
          numberOfChannels: 1,
          bitRate: 32000,
        },
        ios: {
          extension: '.m4a',
          audioQuality: Audio.IOSAudioQuality.LOW,
          sampleRate: 16000,
          numberOfChannels: 1,
          bitRate: 32000,
        },
        web: {
          mimeType: 'audio/webm',
          bitsPerSecond: 32000,
        },
      });

      setRecording(newRecording);
      setIsRecording(true);
      setRecordingDuration(0);

      // Update duration every second
      const interval = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);

      // Store interval ID to clear it later
      (newRecording as any)._durationInterval = interval;
    } catch (error) {
      console.error('Failed to start recording:', error);
    }
  }

  async function stopRecording() {
    if (!recording) return;

    try {
      setIsRecording(false);

      // Clear duration interval
      if ((recording as any)._durationInterval) {
        clearInterval((recording as any)._durationInterval);
      }

      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();

      if (uri) {
        onSend(uri, recordingDuration);
      }

      setRecording(null);
      setRecordingDuration(0);
    } catch (error) {
      console.error('Failed to stop recording:', error);
    }
  }

  function formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  if (isRecording) {
    return (
      <View style={styles.recordingContainer}>
        <View style={styles.recordingIndicator}>
          <View style={styles.recordingDot} />
          <Text style={styles.recordingText}>Запись... {formatDuration(recordingDuration)}</Text>
        </View>
        <Pressable style={styles.stopButton} onPress={stopRecording}>
          <Text style={styles.stopIcon}>⏹️</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable
      style={[styles.recordButton, disabled && styles.recordButtonDisabled]}
      onPress={startRecording}
      disabled={disabled}
    >
      <Text style={styles.recordIcon}>🎤</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  recordButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordButtonDisabled: {
    backgroundColor: '#d9e2ec',
  },
  recordIcon: {
    fontSize: 20,
  },
  recordingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff3f3',
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: '#ffcccc',
  },
  recordingIndicator: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ff4444',
  },
  recordingText: {
    fontSize: 14,
    color: '#cc0000',
    fontWeight: '700',
  },
  stopButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ff4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopIcon: {
    fontSize: 16,
  },
});
