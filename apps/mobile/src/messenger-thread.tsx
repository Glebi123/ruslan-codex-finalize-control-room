import type { RefObject } from "react";
import { ScrollView, StyleSheet, Text, TextInput, Pressable, View } from "react-native";

import { colors, radius, shadow } from "./theme";
import type { ChatMessage, ChatRole } from "./types";
import { VoiceMessagePlayer } from "./voice-message-player";
import { VoiceMessageRecorder } from "./voice-message-recorder";

type MessengerThreadOption = {
  id: string;
  label: string;
};

type MessengerThreadProps = {
  title: string;
  subtitle?: string;
  statusLabel?: string;
  avatarText?: string;
  currentUserRole: Exclude<ChatRole, "system">;
  messages: ChatMessage[];
  emptyTitle: string;
  emptyBody: string;
  draft: string;
  onChangeDraft: (value: string) => void;
  onSend: () => void;
  onVoiceSend?: (uri: string, durationSeconds: number) => void;
  canSend: boolean;
  disabled?: boolean;
  inputPlaceholder: string;
  inputRef?: RefObject<TextInput | null>;
  onFocusInput?: () => void;
  options?: MessengerThreadOption[];
  selectedOptionId?: string | null;
  onSelectOption?: (id: string) => void;
};

function isOwnMessage(role: ChatMessage["role"], currentUserRole: Exclude<ChatRole, "system">) {
  return role === currentUserRole;
}

function formatMeta(message: ChatMessage) {
  return `${message.author} • ${message.time}`;
}

export function MessengerThread({
  title,
  subtitle,
  statusLabel,
  avatarText,
  currentUserRole,
  messages,
  emptyTitle,
  emptyBody,
  draft,
  onChangeDraft,
  onSend,
  onVoiceSend,
  canSend,
  disabled = false,
  inputPlaceholder,
  inputRef,
  onFocusInput,
  options = [],
  selectedOptionId = null,
  onSelectOption,
}: MessengerThreadProps) {
  return (
    <View style={styles.shell}>
      <View style={styles.headerCard}>
        <View style={styles.headerRow}>
          <View style={styles.headerIdentity}>
            {avatarText ? (
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{avatarText}</Text>
              </View>
            ) : null}
            <View style={styles.headerCopy}>
              <Text style={styles.headerTitle}>{title}</Text>
              {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
            </View>
          </View>
        </View>

        {statusLabel ? (
          <View style={styles.statusPill}>
            <Text style={styles.statusPillLabel}>Статус чата</Text>
            <Text style={styles.statusPillText}>{statusLabel}</Text>
          </View>
        ) : null}

        {options.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.optionRow}
          >
            {options.map((option) => {
              const isActive = option.id === selectedOptionId;
              return (
                <Pressable
                  key={option.id}
                  style={[styles.optionChip, isActive && styles.optionChipActive]}
                  onPress={() => onSelectOption?.(option.id)}
                >
                  <Text style={[styles.optionChipText, isActive && styles.optionChipTextActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      <View style={styles.threadSurface}>
        <View style={styles.timeline}>
          {messages.length > 0 ? (
            messages.map((message) => {
              const own = isOwnMessage(message.role, currentUserRole);
              const isSystem = message.role === "system";
              return (
                <View
                  key={message.id}
                  style={[
                    styles.messageRow,
                    own ? styles.messageRowOwn : styles.messageRowPeer,
                    isSystem && styles.messageRowSystem,
                  ]}
                >
                  <View
                    style={[
                      styles.messageBubble,
                      own
                        ? styles.messageBubbleOwn
                        : isSystem
                          ? styles.messageBubbleSystem
                          : styles.messageBubblePeer,
                    ]}
                  >
                    <Text
                      style={[
                        styles.messageMeta,
                        own && styles.messageMetaOwn,
                        isSystem && styles.messageMetaSystem,
                      ]}
                    >
                      {formatMeta(message)}
                    </Text>
                    {message.audioUrl ? (
                      <VoiceMessagePlayer
                        audioUrl={message.audioUrl}
                        duration={message.audioDurationSeconds || 0}
                        transcription={message.audioTranscription}
                      />
                    ) : (
                      <Text
                        style={[
                          styles.messageText,
                          own && styles.messageTextOwn,
                          isSystem && styles.messageTextSystem,
                        ]}
                      >
                        {message.text}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })
          ) : emptyTitle || emptyBody ? (
            <View style={styles.emptyCard}>
              {emptyTitle ? <Text style={styles.emptyTitle}>{emptyTitle}</Text> : null}
              {emptyBody ? <Text style={styles.emptyBody}>{emptyBody}</Text> : null}
            </View>
          ) : null}
        </View>

        <View style={styles.composerDock}>
          <View style={styles.composer}>
            {onVoiceSend && (
              <VoiceMessageRecorder
                onSend={onVoiceSend}
                disabled={disabled}
              />
            )}
            <TextInput
              ref={inputRef}
              style={styles.input}
              value={draft}
              onChangeText={onChangeDraft}
              placeholder={inputPlaceholder}
              placeholderTextColor={colors.mutedInk}
              editable={!disabled}
              multiline
              textAlignVertical="top"
              onFocus={onFocusInput}
            />
            <Pressable
              style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
              onPress={onSend}
              disabled={!canSend}
            >
              <Text style={[styles.sendButtonText, !canSend && styles.sendButtonTextDisabled]}>
                Отправить
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    gap: 12,
  },
  headerCard: {
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    padding: 14,
    gap: 10,
    ...shadow,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  headerIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.blueLine,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: colors.accent,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    color: colors.ink,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
  },
  headerSubtitle: {
    color: colors.mutedInk,
    fontSize: 13,
    lineHeight: 18,
  },
  statusPill: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#f8fbff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  statusPillLabel: {
    color: colors.mutedInk,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  statusPillText: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 18,
  },
  optionRow: {
    gap: 8,
  },
  optionChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  optionChipActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  optionChipText: {
    color: colors.mutedInk,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  optionChipTextActive: {
    color: colors.accent,
  },
  threadSurface: {
    overflow: "hidden",
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    ...shadow,
  },
  timeline: {
    minHeight: 260,
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 18,
    backgroundColor: "#fbfdff",
  },
  messageRow: {
    flexDirection: "row",
  },
  messageRowPeer: {
    justifyContent: "flex-start",
  },
  messageRowOwn: {
    justifyContent: "flex-end",
  },
  messageRowSystem: {
    justifyContent: "center",
  },
  messageBubble: {
    maxWidth: "86%",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
    borderWidth: 1,
  },
  messageBubblePeer: {
    backgroundColor: "#ffffff",
    borderColor: "#e3ebf4",
  },
  messageBubbleOwn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.blueLine,
  },
  messageBubbleSystem: {
    backgroundColor: "#f3f6fa",
    borderColor: "#e2e8f0",
  },
  messageMeta: {
    color: colors.mutedInk,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
  },
  messageMetaOwn: {
    color: colors.accent,
  },
  messageMetaSystem: {
    color: "#66758a",
  },
  messageText: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 21,
  },
  messageTextOwn: {
    color: colors.ink,
  },
  messageTextSystem: {
    color: "#334155",
  },
  emptyCard: {
    alignSelf: "center",
    maxWidth: 280,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#ffffff",
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 8,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    textAlign: "center",
  },
  emptyBody: {
    color: colors.mutedInk,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  composerDock: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 140,
    borderRadius: 18,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: colors.line,
    color: colors.ink,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  sendButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  sendButtonDisabled: {
    backgroundColor: "#d9e2ec",
  },
  sendButtonText: {
    color: "#ffffff",
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
  },
  sendButtonTextDisabled: {
    color: "#7d8ea2",
  },
});
