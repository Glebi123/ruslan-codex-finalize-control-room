import { Audio } from 'expo-av';
import { useState, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';

import { colors, radius } from './theme';

type VoiceMessagePlayerProps = {
  audioUrl: string;
  duration: number;
  transcription?: string;
};

export function VoiceMessagePlayer({
  audioUrl,
  duration,
  transcription,
}: VoiceMessagePlayerProps) {
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);

  async function playSound() {
    try {
      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: audioUrl },
        { shouldPlay: true }
      );

      setSound(newSound);
      setIsPlaying(true);

      newSound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded) {
          setPosition(status.positionMillis / 1000);
          if (status.didJustFinish) {
            setIsPlaying(false);
            setPosition(0);
          }
        }
      });
    } catch (error) {
      console.error('Error playing sound:', error);
    }
  }

  async function pauseSound() {
    if (sound) {
      await sound.pauseAsync();
      setIsPlaying(false);
    }
  }

  useEffect(() => {
    return sound
      ? () => {
          sound.unloadAsync();
        }
      : undefined;
  }, [sound]);

  function formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  const progress = duration > 0 ? (position / duration) * 100 : 0;

  return (
    <View style={styles.container}>
      <View style={styles.player}>
        <Pressable
          style={styles.playButton}
          onPress={isPlaying ? pauseSound : playSound}
        >
          <Text style={styles.playIcon}>{isPlaying ? '⏸️' : '▶️'}</Text>
        </Pressable>

        <View style={styles.waveformContainer}>
          <View style={styles.waveform}>
            <View style={[styles.progress, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.duration}>{formatDuration(position || duration)}</Text>
        </View>
      </View>

      {transcription && (
        <View style={styles.transcriptionContainer}>
          <Text style={styles.transcriptionLabel}>Текст:</Text>
          <Text style={styles.transcriptionText}>{transcription}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  playButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: {
    fontSize: 16,
  },
  waveformContainer: {
    flex: 1,
    gap: 4,
  },
  waveform: {
    height: 4,
    backgroundColor: '#e3ebf4',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progress: {
    height: '100%',
    backgroundColor: colors.accent,
  },
  duration: {
    fontSize: 11,
    color: colors.mutedInk,
    fontWeight: '600',
  },
  transcriptionContainer: {
    paddingTop: 4,
    gap: 2,
  },
  transcriptionLabel: {
    fontSize: 10,
    color: colors.mutedInk,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  transcriptionText: {
    fontSize: 13,
    color: colors.ink,
    lineHeight: 18,
  },
});
