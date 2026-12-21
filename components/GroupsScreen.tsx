/** @jsxImportSource react */
import React, { useState, useMemo, useRef, useEffect, type ComponentRef, type Dispatch, type SetStateAction } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  Clock3,
  HeartHandshake,
  Info,
  Lock,
  LogOut,
  Mic,
  Pin,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import { AppHeader } from './AppHeader';
import { KeyboardAvoidingContainer } from './KeyboardAvoidingContainer';
import { SearchBar } from './SearchBar';
import { FiligraneWatermark } from './FiligraneWatermark';
import { VoiceMessagePlayer, formatVoiceDuration } from './VoiceMessagePlayer';
import { formatUnreadCountBadge } from '../lib/community-notifications-state';
import { useKeyboardVisible } from '../lib/keyboard';
import {
  CommunityApiError,
  deleteCommunityMessage,
  fetchCommunityMembersForModerator,
  fetchCommunityMessages,
  leaveOrCancelCommunity,
  loadCommunities,
  mergeCommunityMessages,
  moderateCommunityMember,
  pinCommunityMessage,
  requestJoinCommunity,
  resolveCommunityPalette,
  sendCommunityMessage,
  sendCommunityVoiceMessage,
  setCommunityReadOnly,
  toggleCommunityNotifications,
  type CommunityItem,
  type CommunityMessageItem,
  type ModeratorCommunityMember,
} from '../lib/communities-api';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';

function CommunityVisual({
  group,
  isDark,
  iconSize,
  style,
}: {
  group: CommunityItem;
  isDark: boolean;
  iconSize: number;
  style: object;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const palette = resolveCommunityPalette(group.color);
  const showPhoto = Boolean(group.photoUrl && failedUrl !== group.photoUrl);

  if (showPhoto) {
    return (
      <View
        style={[
          style,
          { backgroundColor: isDark ? palette.darkBg : palette.lightBg, overflow: 'hidden' },
        ]}
      >
        <Image
          source={{ uri: group.photoUrl }}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
          onError={() => setFailedUrl(group.photoUrl ?? null)}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        style,
        { backgroundColor: isDark ? palette.darkBg : palette.lightBg, alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <HeartHandshake size={iconSize} color={palette.accent} strokeWidth={1.75} />
    </View>
  );
}

type Props = {
  communities?: CommunityItem[];
  loading?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onUpdateCommunities?: Dispatch<SetStateAction<CommunityItem[]>>;
  onBack?: () => void;
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
  unreadNotifCount?: number;
  initialGroupId?: string;
  navHeight?: number;
  onDetailOpenChange?: (open: boolean) => void;
  onActiveGroupChange?: (groupId: string | null) => void;
};

export function GroupsScreen({
  communities: parentCommunities,
  loading = false,
  refreshing = false,
  onRefresh,
  onUpdateCommunities,
  onBack,
  onOpenProfile,
  onOpenNotifications,
  unreadNotifCount,
  initialGroupId,
  navHeight = 80,
  onDetailOpenChange,
  onActiveGroupChange,
}: Props) {
  const { isDark, colors: c } = useTheme();
  const { t, locale } = useLanguage();
  const s = useMemo(() => createGroupsStyles(c, isDark), [c, isDark]);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const compact = width < 370;
  const gutter = compact ? 16 : 20;

  const [localCommunities, setLocalCommunities] = useState<CommunityItem[]>([]);
  const communities = parentCommunities ?? localCommunities;
  const updateCommunities: Dispatch<SetStateAction<CommunityItem[]>> =
    onUpdateCommunities ?? setLocalCommunities;

  const [activeTab, setActiveTab] = useState<'my-groups' | 'discover'>('my-groups');
  const [selectedCategory, setSelectedCategory] = useState<string>('Tous');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initialGroupId ?? null);
  const selectedGroup = useMemo(
    () => (selectedGroupId ? communities.find(g => g.id === selectedGroupId) ?? null : null),
    [communities, selectedGroupId],
  );

  // État du chat réel
  const [messages, setMessages] = useState<CommunityMessageItem[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showModModal, setShowModModal] = useState(false);
  const [modMembers, setModMembers] = useState<ModeratorCommunityMember[]>([]);
  const [modLoading, setModLoading] = useState(false);
  const [modBusyId, setModBusyId] = useState<string | null>(null);
  const chatScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const isNearBottomRef = useRef(true);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);

  useEffect(() => {
    if (parentCommunities !== undefined) return;
    const controller = new AbortController();
    void loadCommunities(controller.signal).then(rows => {
      if (!controller.signal.aborted) setLocalCommunities(rows);
    });
    return () => controller.abort();
  }, [parentCommunities]);

  // Charge et rafraîchit la conversation active en temps quasi réel (toutes les 3,5 s au premier plan).
  useEffect(() => {
    if (!selectedGroup || selectedGroup.myStatus !== 'member') {
      setMessages([]);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setMessagesLoading(true);
    isNearBottomRef.current = true;

    const fetchMsgs = (initial = false) => {
      if (AppState.currentState !== 'active' && !initial) return;
      void fetchCommunityMessages(selectedGroup.id, controller.signal)
        .then(rows => {
          if (!active) return;
          setMessages(prev => mergeCommunityMessages(prev, rows));
          updateCommunities(prev => {
            const target = prev.find(g => g.id === selectedGroup.id);
            if (!target || target.unreadCount === 0) return prev;
            return prev.map(g => (g.id === selectedGroup.id ? { ...g, unreadCount: 0 } : g));
          });
          if (initial || isNearBottomRef.current) {
            requestAnimationFrame(() => {
              chatScrollRef.current?.scrollToEnd({ animated: !initial });
            });
          }
        })
        .catch(error => {
          if (!active || controller.signal.aborted) return;
          if (error instanceof CommunityApiError && (error.status === 403 || error.status === 404)) {
            setSelectedGroupId(null);
            onRefresh?.();
            Alert.alert('Accès mis à jour', error.message);
          }
        })
        .finally(() => {
          if (active && initial) setMessagesLoading(false);
        });
    };

    fetchMsgs(true);
    const timer = setInterval(() => fetchMsgs(false), 3500);
    const appSub = AppState.addEventListener('change', state => {
      if (state === 'active') fetchMsgs(false);
    });
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      appSub.remove();
    };
  }, [selectedGroup?.id, selectedGroup?.myStatus]);

  useEffect(() => {
    if (!selectedGroup || selectedGroup.myStatus !== 'member' || selectedGroup.myRole !== 'moderator') {
      setModMembers([]);
      return;
    }
    let active = true;
    setModLoading(true);
    void fetchCommunityMembersForModerator(selectedGroup.id)
      .then(res => {
        if (active) setModMembers(res.members);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setModLoading(false);
      });
    return () => { active = false; };
  }, [selectedGroup?.id, selectedGroup?.myRole, selectedGroup?.myStatus, showModModal]);

  useEffect(() => {
    if (initialGroupId !== undefined) {
      setSelectedGroupId(initialGroupId);
    }
  }, [initialGroupId]);

  useEffect(() => {
    onDetailOpenChange?.(selectedGroup !== null);
    onActiveGroupChange?.(selectedGroup?.id ?? null);
  }, [selectedGroup, onDetailOpenChange, onActiveGroupChange]);

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showModModal) {
        setShowModModal(false);
        return true;
      }
      if (showInfoModal) {
        setShowInfoModal(false);
        return true;
      }
      if (selectedGroup) {
        setSelectedGroupId(null);
        return true;
      }
      if (searchQuery.trim().length > 0) {
        setSearchQuery('');
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      return false;
    });
    return () => handler.remove();
  }, [selectedGroup, showInfoModal, showModModal, searchQuery, onBack]);

  const categories = useMemo(() => {
    const dynamic = Array.from(new Set(communities.map(g => g.category).filter(Boolean)));
    return ['Tous', ...dynamic];
  }, [communities]);

  const filteredCommunities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return communities.filter(g => {
      const isMine = g.myStatus === 'member' || g.myStatus === 'pending';
      if (activeTab === 'my-groups' && !isMine) return false;
      if (activeTab === 'discover' && isMine) return false;

      if (activeTab === 'discover' && selectedCategory !== 'Tous' && g.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.adminName.toLowerCase().includes(q)
      );
    });
  }, [communities, activeTab, selectedCategory, searchQuery]);

  const myActiveGroups = useMemo(
    () => filteredCommunities.filter(g => g.myStatus === 'member'),
    [filteredCommunities],
  );
  const myPendingGroups = useMemo(
    () => filteredCommunities.filter(g => g.myStatus === 'pending'),
    [filteredCommunities],
  );

  const handleRequestJoin = async (group: CommunityItem) => {
    if (busyGroupId) return;
    setBusyGroupId(group.id);
    try {
      const status = await requestJoinCommunity(group.id);
      updateCommunities(prev =>
        prev.map(g => (g.id === group.id ? { ...g, myStatus: status, decisionReason: undefined } : g)),
      );
      Alert.alert(
        'Demande transmise',
        `Votre demande pour rejoindre « ${group.name} » a bien été enregistrée. Un administrateur de cette communauté validera votre adhésion.`,
        [{ text: 'Compris' }],
      );
      onRefresh?.();
    } catch (err) {
      Alert.alert('Adhésion impossible', err instanceof Error ? err.message : 'Veuillez réessayer.');
    } finally {
      setBusyGroupId(null);
    }
  };

  const handleCancelOrLeave = (group: CommunityItem) => {
    const isPending = group.myStatus === 'pending';
    Alert.alert(
      isPending ? 'Annuler la demande ?' : `Quitter « ${group.name} » ?`,
      isPending
        ? 'Votre demande d’adhésion en attente sera retirée.'
        : 'Vous ne recevrez plus les messages de cette communauté et devrez refaire une demande pour revenir.',
      [
        { text: 'Conserver', style: 'cancel' },
        {
          text: isPending ? 'Annuler la demande' : 'Quitter',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyGroupId(group.id);
              try {
                await leaveOrCancelCommunity(group.id);
                updateCommunities(prev =>
                  prev.map(g => (g.id === group.id ? { ...g, myStatus: 'none', myRole: null } : g)),
                );
                if (selectedGroupId === group.id) setSelectedGroupId(null);
                setShowInfoModal(false);
                onRefresh?.();
              } catch (err) {
                Alert.alert('Opération impossible', err instanceof Error ? err.message : 'Veuillez réessayer.');
              } finally {
                setBusyGroupId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const handleToggleNotifications = async (group: CommunityItem) => {
    const next = !group.notificationsEnabled;
    updateCommunities(prev =>
      prev.map(g => (g.id === group.id ? { ...g, notificationsEnabled: next } : g)),
    );
    try {
      await toggleCommunityNotifications(group.id, next);
      Alert.alert(
        next ? 'Notifications activées' : 'Notifications désactivées',
        next
          ? `Vous recevrez les alertes pour « ${group.name} ».`
          : `Les alertes sont en sourdine pour « ${group.name} ».`,
      );
    } catch (err) {
      updateCommunities(prev =>
        prev.map(g => (g.id === group.id ? { ...g, notificationsEnabled: !next } : g)),
      );
      Alert.alert('Réglage indisponible', err instanceof Error ? err.message : 'Veuillez réessayer.');
    }
  };

  const handleSendMessage = async () => {
    const text = inputText.trim();
    if (!text || !selectedGroup || sending) return;
    const tempId = `temp-${Date.now()}`;
    const optimistic: CommunityMessageItem = {
      id: tempId,
      communityId: selectedGroup.id,
      senderName: 'Moi',
      senderRole: selectedGroup.myRole === 'moderator' ? 'moderator' : 'member',
      avatarInitials: 'M',
      body: text,
      createdAt: new Date().toISOString(),
      timeLabel: 'Envoi…',
      isMe: true,
      pending: true,
    };
    setInputText('');
    setMessages(prev => [...prev, optimistic]);
    requestAnimationFrame(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
    });

    setSending(true);
    try {
      const created = await sendCommunityMessage(selectedGroup.id, text);
      setMessages(prev => prev.map(m => (m.id === tempId ? created : m)));
    } catch (err) {
      setMessages(prev => prev.filter(m => m.id !== tempId));
      setInputText(text);
      Alert.alert('Envoi impossible', err instanceof Error ? err.message : 'Veuillez réessayer.');
    } finally {
      setSending(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!selectedGroup || sending || recorderState.isRecording) return;
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone requis', 'Autorisez l’accès au microphone pour enregistrer un message vocal.');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      Alert.alert('Enregistrement impossible', 'Le microphone n’a pas pu démarrer.');
    }
  };

  const cancelVoiceRecording = async () => {
    try {
      if (recorderState.isRecording) await recorder.stop();
    } catch {}
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  };

  const sendVoiceRecording = async () => {
    if (!selectedGroup || (!recorderState.isRecording && !recorder.isRecording)) return;
    const durationMs = Math.max(500, recorderState.durationMillis || Math.round((recorder.currentTime || 0) * 1000) || 1000);
    setSending(true);
    try {
      const stopResult = await recorder.stop() as unknown as { url?: string | null } | undefined;
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = stopResult?.url || recorder.uri;
      if (!uri) throw new Error('Audio introuvable.');

      const tempId = `temp-voice-${Date.now()}`;
      const optimistic: CommunityMessageItem = {
        id: tempId,
        communityId: selectedGroup.id,
        senderName: 'Moi',
        senderRole: selectedGroup.myRole === 'moderator' ? 'moderator' : 'member',
        avatarInitials: 'M',
        body: 'Message vocal',
        audioUrl: uri,
        audioDurationMs: durationMs,
        createdAt: new Date().toISOString(),
        timeLabel: 'Envoi…',
        isMe: true,
        pending: true,
      };
      setMessages(prev => [...prev, optimistic]);
      requestAnimationFrame(() => chatScrollRef.current?.scrollToEnd({ animated: true }));

      const created = await sendCommunityVoiceMessage(selectedGroup.id, uri, durationMs);
      setMessages(prev => prev.map(m => (m.id === tempId ? created : m)));
    } catch (err) {
      setMessages(prev => prev.filter(m => !m.id.startsWith('temp-voice-')));
      Alert.alert('Envoi vocal impossible', err instanceof Error ? err.message : 'Veuillez réessayer.');
    } finally {
      setSending(false);
    }
  };

  const handleMessageActions = (msg: CommunityMessageItem) => {
    if (!selectedGroup || msg.pending) return;
    const isMod = selectedGroup.myRole === 'moderator';
    if (!isMod && !msg.isMe) return;

    const actions: { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (isMod) {
      const willPin = !msg.pinnedAt;
      actions.push({
        text: willPin ? 'Épingler ce message' : 'Désépingler',
        onPress: () => {
          void pinCommunityMessage(selectedGroup.id, msg.id, willPin)
            .then(updated => {
              setMessages(prev =>
                prev.map(m =>
                  m.id === updated.id ? updated : willPin ? { ...m, pinnedAt: null } : m,
                ),
              );
            })
            .catch(err => Alert.alert('Action impossible', err instanceof Error ? err.message : 'Erreur.'));
        },
      });
    }
    if (isMod || msg.isMe) {
      actions.push({
        text: 'Supprimer le message',
        style: 'destructive',
        onPress: () => {
          void deleteCommunityMessage(selectedGroup.id, msg.id)
            .then(() => {
              setMessages(prev => prev.filter(m => m.id !== msg.id));
            })
            .catch(err => Alert.alert('Suppression impossible', err instanceof Error ? err.message : 'Erreur.'));
        },
      });
    }
    actions.push({ text: 'Fermer', style: 'cancel' });
    Alert.alert(msg.senderName, msg.body, actions);
  };

  const handleModeratorDecision = async (userId: string, status: 'member' | 'rejected' | 'suspended') => {
    if (!selectedGroup || modBusyId) return;
    setModBusyId(userId);
    try {
      const updated = await moderateCommunityMember(selectedGroup.id, userId, status);
      setModMembers(prev => {
        if (status === 'rejected' || status === 'suspended') {
          return prev.filter(m => m.userId !== userId);
        }
        return prev.map(m => (m.userId === userId ? updated : m));
      });
      onRefresh?.();
    } catch (err) {
      Alert.alert('Modération impossible', err instanceof Error ? err.message : 'Veuillez réessayer.');
    } finally {
      setModBusyId(null);
    }
  };

  const handleToggleReadOnly = async (next: boolean) => {
    if (!selectedGroup) return;
    updateCommunities(prev =>
      prev.map(g => (g.id === selectedGroup.id ? { ...g, readOnly: next } : g)),
    );
    try {
      await setCommunityReadOnly(selectedGroup.id, next);
    } catch (err) {
      updateCommunities(prev =>
        prev.map(g => (g.id === selectedGroup.id ? { ...g, readOnly: !next } : g)),
      );
      Alert.alert('Modification impossible', err instanceof Error ? err.message : 'Veuillez réessayer.');
    }
  };

  const renderBadgeIcon = (group: CommunityItem, size: number, containerStyle: object) => (
    <CommunityVisual group={group} isDark={isDark} iconSize={size} style={containerStyle} />
  );

  // --- VUE DE CONVERSATION ---
  if (selectedGroup) {
    const isMember = selectedGroup.myStatus === 'member';
    const isModerator = isMember && selectedGroup.myRole === 'moderator';
    const canWrite = isMember && (!selectedGroup.readOnly || isModerator);
    const pendingRequestsCount = modMembers.filter(m => m.status === 'pending').length;
    const pinnedMessage = messages.find(m => Boolean(m.pinnedAt));

    return (
      <View style={s.root}>
        <FiligraneWatermark opacity={0.15} />
        <View style={s.grow}>
          <View style={s.chatHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retour aux communautés"
              onPress={() => setSelectedGroupId(null)}
              style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
            >
              <ArrowLeft size={22} color={c.text} strokeWidth={2} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Détails de ${selectedGroup.name}`}
              onPress={() => setShowInfoModal(true)}
              style={s.chatHeaderCenter}
            >
              {renderBadgeIcon(selectedGroup, 20, s.chatHeaderAvatar)}
              <View style={s.chatHeaderTexts}>
                <Text numberOfLines={1} style={s.chatHeaderTitle}>
                  {selectedGroup.name}
                </Text>
                <Text numberOfLines={1} style={s.chatHeaderSubtitle}>
                  {t('groups.membersCount', { count: selectedGroup.membersCount })}
                  {isModerator ? ` · ${t('groups.moderator')}` : ''}
                  {selectedGroup.readOnly ? ` · ${locale === 'en' ? 'Read-only' : 'Lecture seule'}` : ''}
                </Text>
              </View>
            </Pressable>

            <View style={s.chatHeaderActions}>
              {isModerator && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Gestion du groupe animateur"
                  onPress={() => setShowModModal(true)}
                  style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
                >
                  <ShieldCheck size={20} color={c.action} strokeWidth={2} />
                  {pendingRequestsCount > 0 && (
                    <View style={s.modPendingDot}>
                      <Text style={s.modPendingDotText}>{pendingRequestsCount}</Text>
                    </View>
                  )}
                </Pressable>
              )}

              {isMember && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    selectedGroup.notificationsEnabled
                      ? 'Désactiver les alertes pour ce groupe'
                      : 'Activer les alertes pour ce groupe'
                  }
                  onPress={() => handleToggleNotifications(selectedGroup)}
                  style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
                >
                  {selectedGroup.notificationsEnabled ? (
                    <Bell size={20} color={c.action} strokeWidth={2} />
                  ) : (
                    <BellOff size={20} color={c.muted} strokeWidth={1.5} />
                  )}
                </Pressable>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Informations sur la communauté"
                onPress={() => setShowInfoModal(true)}
                style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
              >
                <Info size={20} color={c.text} strokeWidth={1.75} />
              </Pressable>
            </View>
          </View>

          {pinnedMessage && (
            <Pressable
              accessibilityRole="button"
              onPress={() => isModerator && handleMessageActions(pinnedMessage)}
              style={s.pinnedBanner}
            >
              <Pin size={14} color={c.action} strokeWidth={2} />
              <Text numberOfLines={1} style={s.pinnedBannerText}>
                <Text style={{ fontFamily: fonts.bold }}>{pinnedMessage.senderName} : </Text>
                {pinnedMessage.body}
              </Text>
            </Pressable>
          )}

          {showInfoModal && (
            <View style={s.infoCardDrawer}>
              <View style={s.infoCardDrawerHeader}>
                <Text style={s.infoCardDrawerTitle}>À propos de la communauté</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Fermer les informations"
                  onPress={() => setShowInfoModal(false)}
                  style={s.infoCloseBtn}
                >
                  <X size={18} color={c.text} />
                </Pressable>
              </View>
              <Text style={s.infoCardDrawerBody}>{selectedGroup.description}</Text>
              <View style={s.infoMetaRow}>
                <Text style={s.infoMetaLabel}>Responsables :</Text>
                <Text style={s.infoMetaValue}>{selectedGroup.adminName}</Text>
              </View>
              <View style={s.infoMetaRow}>
                <Text style={s.infoMetaLabel}>Mode d’échange :</Text>
                <Text style={s.infoMetaValue}>
                  {selectedGroup.readOnly
                    ? 'Lecture seule (responsables et animateurs)'
                    : 'Discussions et prières ouvertes aux membres'}
                </Text>
              </View>
              {selectedGroup.myRole === 'moderator' && (
                <View style={s.infoMetaRow}>
                  <Text style={s.infoMetaLabel}>Votre rôle :</Text>
                  <Text style={s.infoMetaValue}>Animateur</Text>
                </View>
              )}
              {selectedGroup.myStatus !== 'none' && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleCancelOrLeave(selectedGroup)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingVertical: 6 }}
                >
                  <LogOut size={15} color={c.critical} />
                  <Text style={{ fontFamily: fonts.heading, fontSize: 13, color: c.critical }}>
                    {selectedGroup.myStatus === 'pending' ? 'Annuler ma demande' : 'Quitter la communauté'}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <KeyboardAvoidingContainer
            style={s.grow}
            onKeyboardShow={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
          >
            <ScrollView
              ref={chatScrollRef}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              scrollEventThrottle={100}
              onScroll={e => {
                const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
                isNearBottomRef.current = layoutMeasurement.height + contentOffset.y >= contentSize.height - 80;
              }}
              onContentSizeChange={() => {
                if (isNearBottomRef.current) {
                  chatScrollRef.current?.scrollToEnd({ animated: false });
                }
              }}
              contentContainerStyle={s.chatMessagesContainer}
            >
              <View style={s.welcomeSystemBox}>
                <Shield size={20} color={c.action} />
                <Text style={s.welcomeSystemTitle}>Espace de communion fraternelle</Text>
                <Text style={s.welcomeSystemText}>
                  Les échanges ici sont fondés sur l’édification mutuelle, le respect et la prière.
                </Text>
              </View>

              {!isMember ? (
                <View style={s.welcomeSystemBox}>
                  <Text style={s.welcomeSystemTitle}>
                    {selectedGroup.myStatus === 'pending'
                      ? 'Validation en attente'
                      : 'Adhésion requise'}
                  </Text>
                  <Text style={s.welcomeSystemText}>
                    {selectedGroup.myStatus === 'pending'
                      ? 'Un administrateur de cette communauté doit valider votre adhésion pour accéder aux messages.'
                      : 'Demandez à rejoindre cette communauté pour participer aux échanges.'}
                  </Text>
                  {selectedGroup.myStatus !== 'pending' && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={busyGroupId === selectedGroup.id}
                      onPress={() => handleRequestJoin(selectedGroup)}
                      style={({ pressed }) => [s.joinButton, { marginTop: 10 }, pressed && s.pressed]}
                    >
                      <UserPlus size={16} color="#FFFFFF" strokeWidth={2} />
                      <Text style={s.joinButtonText}>Rejoindre</Text>
                    </Pressable>
                  )}
                </View>
              ) : messagesLoading ? (
                <ActivityIndicator color={c.action} style={{ marginTop: 24 }} />
              ) : messages.length === 0 ? (
                <View style={s.welcomeSystemBox}>
                  <Text style={s.welcomeSystemText}>
                    Aucun message pour le moment. Soyez le premier à partager un sujet de prière.
                  </Text>
                </View>
              ) : (
                messages.map(msg => (
                  <View
                    key={msg.id}
                    style={[s.messageRow, msg.isMe ? s.messageRowMe : s.messageRowOther]}
                  >
                    {!msg.isMe && (
                      <View style={s.senderAvatar}>
                        <Text style={s.senderAvatarText}>{msg.avatarInitials}</Text>
                      </View>
                    )}

                    <Pressable
                      onLongPress={() => handleMessageActions(msg)}
                      delayLongPress={260}
                      style={[
                        s.messageBubble,
                        msg.isMe ? s.messageBubbleMe : s.messageBubbleOther,
                      ]}
                    >
                      {!msg.isMe && (
                        <View style={s.senderHeaderRow}>
                          <Text style={s.senderName}>{msg.senderName}</Text>
                          {msg.senderRole === 'admin' && (
                            <View style={s.adminBadge}>
                              <Text style={s.adminBadgeText}>Admin</Text>
                            </View>
                          )}
                          {msg.senderRole === 'moderator' && (
                            <View style={s.animBadge}>
                              <Text style={s.animBadgeText}>Animateur</Text>
                            </View>
                          )}
                        </View>
                      )}

                      {msg.audioUrl ? (
                        <View style={{ gap: 4 }}>
                          <VoiceMessagePlayer
                            uri={msg.audioUrl}
                            durationMs={msg.audioDurationMs}
                            isMe={msg.isMe}
                            colors={c}
                            isDark={isDark}
                          />
                          {msg.body && msg.body !== 'Message vocal' && (
                            <Text style={[s.messageText, msg.isMe && s.messageTextMe]}>{msg.body}</Text>
                          )}
                        </View>
                      ) : (
                        <Text style={[s.messageText, msg.isMe && s.messageTextMe]}>
                          {msg.body}
                        </Text>
                      )}

                      <View style={s.messageFooterRow}>
                        {msg.pinnedAt && (
                          <Pin size={10} color={msg.isMe ? 'rgba(255,255,255,0.8)' : c.action} />
                        )}
                        <Text style={[s.messageTime, msg.isMe && s.messageTimeMe]}>
                          {msg.pending ? 'Envoi…' : msg.timeLabel}
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>

            {isMember && !canWrite ? (
              <View style={[s.readOnlyBanner, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                <Lock size={18} color="#6B4823" />
                <View style={s.readOnlyTexts}>
                  <Text style={s.readOnlyTitle}>{locale === 'en' ? 'Read-only mode' : 'Mode lecture seule'}</Text>
                  <Text style={s.readOnlySubtitle}>
                    {t('groups.readOnlyNotice')}
                  </Text>
                </View>
              </View>
            ) : canWrite ? (
              <View style={[s.chatComposerRoot, { paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 12) }]}>
                <View style={s.quickEmojisRow}>
                  {['🙏 Amen', '🙌 Gloire à Dieu', '🔥', '❤️', 'Prière'].map(item => (
                    <Pressable
                      key={item}
                      accessibilityRole="button"
                      onPress={() => setInputText(prev => (prev ? `${prev} ${item}` : item))}
                      style={({ pressed }) => [s.emojiChip, pressed && s.pressed]}
                    >
                      <Text style={s.emojiChipText}>{item}</Text>
                    </Pressable>
                  ))}
                </View>

                {recorderState.isRecording ? (
                  <View style={s.recordingBar}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Annuler l’enregistrement vocal"
                      onPress={() => { void cancelVoiceRecording(); }}
                      style={({ pressed }) => [s.cancelRecBtn, pressed && s.pressed]}
                    >
                      <Trash2 size={18} color={c.critical} strokeWidth={2} />
                    </Pressable>
                    <View style={s.recordingCenter}>
                      <View style={s.recordingDot} />
                      <Text style={s.recordingTimerText}>
                        Enregistrement · {formatVoiceDuration(recorderState.durationMillis || 0)}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Envoyer le message vocal"
                      disabled={sending}
                      onPress={() => { void sendVoiceRecording(); }}
                      style={({ pressed }) => [s.sendBtn, pressed && s.pressed]}
                    >
                      <Send size={18} color={isDark ? c.onHeroAction : '#FFFFFF'} strokeWidth={2} />
                    </Pressable>
                  </View>
                ) : (
                  <View style={s.chatInputBar}>
                    <TextInput
                      value={inputText}
                      onChangeText={setInputText}
                      placeholder={t('groups.messagePlaceholder')}
                      placeholderTextColor={c.muted}
                      style={s.chatTextInput}
                      multiline
                      editable={!sending}
                    />
                    {inputText.trim().length > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Envoyer le message"
                        disabled={sending}
                        onPress={handleSendMessage}
                        style={({ pressed }) => [s.sendBtn, pressed && s.pressed]}
                      >
                        <Send size={18} color={isDark ? c.onHeroAction : '#FFFFFF'} strokeWidth={2} />
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Enregistrer un message vocal"
                        disabled={sending}
                        onPress={() => { void startVoiceRecording(); }}
                        style={({ pressed }) => [s.sendBtn, pressed && s.pressed]}
                      >
                        <Mic size={19} color={isDark ? c.onHeroAction : '#FFFFFF'} strokeWidth={2} />
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
            ) : selectedGroup.myStatus === 'pending' ? (
              <View style={[s.pendingBanner, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                <Clock3 size={18} color={c.action} strokeWidth={controls.iconStroke} />
                <Text style={s.pendingBannerText}>
                  Votre demande est en cours de validation par les responsables.
                </Text>
              </View>
            ) : null}
          </KeyboardAvoidingContainer>
        </View>

        <Modal
          visible={showModModal}
          animationType="slide"
          transparent
          statusBarTranslucent
          navigationBarTranslucent
          onRequestClose={() => setShowModModal(false)}
        >
          <View style={s.modModalOverlay}>
            <Pressable style={s.modModalScrim} onPress={() => setShowModModal(false)} />
            <View style={[s.modModalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
              <View style={s.modModalHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ShieldCheck size={20} color={c.action} />
                  <Text style={s.modModalTitle}>Espace Animateur</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Fermer"
                  onPress={() => setShowModModal(false)}
                  style={s.infoCloseBtn}
                >
                  <X size={18} color={c.text} />
                </Pressable>
              </View>

              <View style={s.modSettingRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.modSettingTitle}>Mode lecture seule</Text>
                  <Text style={s.modSettingSub}>
                    Seuls les responsables et animateurs peuvent publier.
                  </Text>
                </View>
                <Switch
                  value={selectedGroup.readOnly}
                  onValueChange={val => { void handleToggleReadOnly(val); }}
                  trackColor={{ true: c.action }}
                />
              </View>

              <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
                {modLoading ? (
                  <ActivityIndicator color={c.action} style={{ marginVertical: 20 }} />
                ) : (
                  <>
                    <Text style={s.modSectionLabel}>
                      Demandes en attente ({modMembers.filter(m => m.status === 'pending').length})
                    </Text>
                    {modMembers.filter(m => m.status === 'pending').length === 0 ? (
                      <Text style={s.modEmptyText}>Aucune demande en attente.</Text>
                    ) : (
                      modMembers
                        .filter(m => m.status === 'pending')
                        .map(m => (
                          <View key={m.userId} style={s.modMemberRow}>
                            <Text style={s.modMemberName} numberOfLines={1}>{m.displayName}</Text>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                              <Pressable
                                accessibilityRole="button"
                                disabled={modBusyId === m.userId}
                                onPress={() => { void handleModeratorDecision(m.userId, 'member'); }}
                                style={[s.modActionChip, { backgroundColor: c.action }]}
                              >
                                <Check size={14} color={isDark ? c.onHeroAction : '#FFFFFF'} />
                                <Text style={[s.modActionChipText, { color: isDark ? c.onHeroAction : '#FFFFFF' }]}>
                                  Valider
                                </Text>
                              </Pressable>
                              <Pressable
                                accessibilityRole="button"
                                disabled={modBusyId === m.userId}
                                onPress={() => { void handleModeratorDecision(m.userId, 'rejected'); }}
                                style={[s.modActionChip, { backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.divider }]}
                              >
                                <X size={14} color={c.critical} />
                              </Pressable>
                            </View>
                          </View>
                        ))
                    )}

                    <Text style={[s.modSectionLabel, { marginTop: 14 }]}>
                      Membres ({modMembers.filter(m => m.status === 'member').length})
                    </Text>
                    {modMembers
                      .filter(m => m.status === 'member')
                      .map(m => (
                        <View key={m.userId} style={s.modMemberRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={s.modMemberName} numberOfLines={1}>{m.displayName}</Text>
                            <Text style={s.modMemberRole}>
                              {m.role === 'moderator' ? 'Animateur' : 'Membre'}
                            </Text>
                          </View>
                          {m.role !== 'moderator' && (
                            <Pressable
                              accessibilityRole="button"
                              disabled={modBusyId === m.userId}
                              onPress={() => {
                                Alert.alert(
                                  `Retirer ${m.displayName} ?`,
                                  'Ce membre ne pourra plus accéder aux discussions du groupe.',
                                  [
                                    { text: 'Annuler', style: 'cancel' },
                                    {
                                      text: 'Retirer',
                                      style: 'destructive',
                                      onPress: () => { void handleModeratorDecision(m.userId, 'suspended'); },
                                    },
                                  ],
                                );
                              }}
                              style={[s.modActionChip, { backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.divider }]}
                            >
                              <Text style={[s.modActionChipText, { color: c.critical }]}>Retirer</Text>
                            </Pressable>
                          )}
                        </View>
                      ))}
                  </>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  // --- LISTE PRINCIPALE DES COMMUNAUTÉS ---
  return (
    <View style={s.root}>
      <FiligraneWatermark opacity={0.15} />
      <KeyboardAvoidingContainer style={s.grow}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => onRefresh?.()}
              tintColor={c.action}
              colors={[c.action]}
            />
          }
          contentContainerStyle={[
            s.mainScroll,
            { paddingHorizontal: gutter, paddingBottom: keyboardVisible ? 16 : navHeight + insets.bottom + 36 },
          ]}
        >
          <AppHeader
            title={t('groups.title')}
            subtitle={t('groups.subtitle')}
            onBack={onBack}
            backAccessibilityLabel={t('common.back')}
            onOpenNotifications={onOpenNotifications}
            unreadNotifCount={unreadNotifCount}
          />

          <View style={s.searchContainer}>
            <SearchBar
              value={searchQuery}
              onChangeText={setSearchQuery}
              onClear={() => setSearchQuery('')}
              placeholder={t('groups.searchPlaceholder')}
            />
          </View>

          <View accessibilityRole="tablist" style={s.tabsContainer}>
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Onglet Mes groupes"
              accessibilityState={{ selected: activeTab === 'my-groups' }}
              onPress={() => setActiveTab('my-groups')}
              style={({ pressed }) => [
                s.modeTab,
                activeTab === 'my-groups' && s.modeTabActive,
                pressed && s.pressed,
              ]}
            >
              <Users
                size={18}
                color={activeTab === 'my-groups' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.muted}
                strokeWidth={2}
              />
              <Text
                style={[
                  s.modeTabLabel,
                  activeTab === 'my-groups' && s.modeTabLabelActive,
                ]}
              >
                {t('groups.myGroups')} ({myActiveGroups.length + myPendingGroups.length})
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Onglet Découvrir"
              accessibilityState={{ selected: activeTab === 'discover' }}
              onPress={() => setActiveTab('discover')}
              style={({ pressed }) => [
                s.modeTab,
                activeTab === 'discover' && s.modeTabActive,
                pressed && s.pressed,
              ]}
            >
              <Sparkles
                size={18}
                color={activeTab === 'discover' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.muted}
                strokeWidth={2}
              />
              <Text
                style={[
                  s.modeTabLabel,
                  activeTab === 'discover' && s.modeTabLabelActive,
                ]}
              >
                {t('groups.discover')}
              </Text>
            </Pressable>
          </View>

          {activeTab === 'discover' && categories.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={s.chipScroller}
              contentContainerStyle={s.chipScrollerContent}
            >
              {categories.map(category => {
                const selected = selectedCategory === category;
                return (
                  <Pressable
                    key={category}
                    accessibilityRole="button"
                    accessibilityLabel={`Catégorie ${category}`}
                    accessibilityState={{ selected }}
                    onPress={() => setSelectedCategory(category)}
                    style={({ pressed }) => [
                      s.categoryChip,
                      selected && s.categoryChipActive,
                      pressed && s.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        s.categoryChipText,
                        selected && s.categoryChipTextActive,
                      ]}
                    >
                      {category}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {loading && !communities.length ? (
            <View style={s.emptyState}>
              <ActivityIndicator color={c.action} size="large" />
              <Text style={[s.emptySubtitle, { marginTop: 12, marginBottom: 0 }]}>
                Chargement des communautés…
              </Text>
            </View>
          ) : activeTab === 'my-groups' ? (
            <View style={s.groupsSection}>
              {myActiveGroups.length > 0 && (
                <View style={s.sectionBlock}>
                  <Text accessibilityRole="header" style={s.sectionHeaderTitle}>Groupes rejoints</Text>
                  <View style={s.cardList}>
                    {myActiveGroups.map(group => (
                      <Pressable
                        key={group.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Ouvrir le groupe ${group.name}${group.unreadCount > 0 ? `, ${group.unreadCount} message${group.unreadCount > 1 ? 's' : ''} non lu${group.unreadCount > 1 ? 's' : ''}` : ''}`}
                        onPress={() => setSelectedGroupId(group.id)}
                        style={({ pressed }) => [s.groupCard, pressed && s.pressed]}
                      >
                        {renderBadgeIcon(group, 26, s.groupAvatar)}

                        <View style={s.groupDetails}>
                          <View style={s.groupTitleRow}>
                            <Text textBreakStrategy="balanced" style={s.groupName}>
                              {group.name}
                            </Text>
                            {group.unreadCount > 0 && (
                              <View style={s.unreadBadge}>
                                <Text style={s.unreadText}>{formatUnreadCountBadge(group.unreadCount)}</Text>
                              </View>
                            )}
                          </View>

                          <Text numberOfLines={2} style={s.groupDesc}>
                            {group.description}
                          </Text>

                          <View style={s.groupMetaRow}>
                            <Text style={s.membersCountText}>
                              {group.membersCount} membre(s)
                            </Text>
                            {group.readOnly && (
                              <View style={s.readOnlyPill}>
                                <Lock size={11} color="#6B4823" />
                                <Text style={s.readOnlyPillText}>Lecture seule</Text>
                              </View>
                            )}
                          </View>
                        </View>

                        <ChevronRight size={18} color={c.muted} strokeWidth={1.5} />
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}

              {myPendingGroups.length > 0 && (
                <View style={s.sectionBlock}>
                  <Text accessibilityRole="header" style={s.sectionHeaderTitle}>Demandes en attente</Text>
                  <View style={s.cardList}>
                    {myPendingGroups.map(group => (
                      <View key={group.id} style={s.groupCardPending}>
                        {renderBadgeIcon(group, 26, s.groupAvatar)}

                        <View style={s.groupDetails}>
                          <Text textBreakStrategy="balanced" style={s.groupName}>
                            {group.name}
                          </Text>
                          <Text numberOfLines={2} style={s.groupDesc}>
                            {group.description}
                          </Text>

                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                            <View style={s.pendingBadge}>
                              <Clock3 size={14} color={c.amberText} strokeWidth={controls.iconStroke} />
                              <Text style={s.pendingBadgeText}>En attente</Text>
                            </View>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => handleCancelOrLeave(group)}
                              disabled={busyGroupId === group.id}
                            >
                              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: c.muted }}>
                                Annuler
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {myActiveGroups.length === 0 && myPendingGroups.length === 0 && (
                <View style={s.emptyState}>
                  <View style={s.emptyIconCircle}>
                    <Users size={36} color={c.action} strokeWidth={1.5} />
                  </View>
                  <Text style={s.emptyTitle}>Aucune communauté pour l’instant</Text>
                  <Text style={s.emptySubtitle}>
                    Explorez les communautés disponibles pour envoyer votre demande d’adhésion.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Découvrir les communautés"
                    onPress={() => setActiveTab('discover')}
                    style={({ pressed }) => [s.emptyActionBtn, pressed && s.pressed]}
                  >
                    <Text style={s.emptyActionBtnText}>Explorer les communautés</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : (
            <View style={s.groupsSection}>
              {filteredCommunities.length === 0 ? (
                <View style={s.emptyState}>
                  <Text style={s.emptyTitle}>Aucune communauté disponible</Text>
                  <Text style={s.emptySubtitle}>
                    {searchQuery.trim() || selectedCategory !== 'Tous'
                      ? 'Aucune communauté ne correspond à votre filtre.'
                      : 'Aucune nouvelle communauté à découvrir pour le moment.'}
                  </Text>
                  {(searchQuery.trim() || selectedCategory !== 'Tous') && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setSearchQuery('');
                        setSelectedCategory('Tous');
                      }}
                      style={({ pressed }) => [s.emptyActionBtn, pressed && s.pressed]}
                    >
                      <Text style={s.emptyActionBtnText}>Réinitialiser les filtres</Text>
                    </Pressable>
                  )}
                </View>
              ) : (
                <View style={s.cardList}>
                  {filteredCommunities.map(group => (
                      <View key={group.id} style={s.discoverCard}>
                        <CommunityVisual group={group} isDark={isDark} iconSize={42} style={s.discoverCover} />

                        <View style={s.discoverContent}>
                          <View style={s.discoverTopRow}>
                            <View style={s.categoryTagBadge}>
                              <Text style={s.categoryTagText}>{group.category}</Text>
                            </View>
                            {group.readOnly && (
                              <View style={s.readOnlyPill}>
                                <Lock size={11} color="#6B4823" />
                                <Text style={s.readOnlyPillText}>Lecture seule</Text>
                              </View>
                            )}
                          </View>

                          <Text style={s.discoverTitle}>{group.name}</Text>
                          <Text style={s.discoverDesc}>{group.description}</Text>

                          {group.myStatus === 'rejected' && (
                            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: c.critical }}>
                              Demande précédente refusée{group.decisionReason ? ` : ${group.decisionReason}` : ''}
                            </Text>
                          )}

                          <View style={s.discoverFooter}>
                            <Text style={s.discoverMeta}>
                              {group.membersCount} membre(s) · {group.adminName}
                            </Text>

                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Demander à rejoindre ${group.name}`}
                              disabled={busyGroupId === group.id}
                              onPress={() => handleRequestJoin(group)}
                              style={({ pressed }) => [s.joinButton, pressed && s.pressed]}
                            >
                              <UserPlus size={16} color="#FFFFFF" strokeWidth={2} />
                              <Text style={s.joinButtonText}>
                                {busyGroupId === group.id ? 'Envoi…' : 'Rejoindre'}
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingContainer>
    </View>
  );
}

function createGroupsStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: c.canvas,
  },
  grow: {
    flex: 1,
  },
  mainScroll: {
    paddingTop: 12,
  },
  iconButton: {
    width: controls.touchSize,
    height: controls.touchSize,
    borderRadius: 24,
    backgroundColor: c.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: isDark ? c.moonlightBorder : c.divider,
  },
  searchContainer: {
    marginBottom: 16,
  },
  tabsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: isDark ? c.surfaceRaised : '#EAE6DC',
    borderRadius: 28,
    padding: 4,
    marginBottom: 16,
  },
  modeTab: {
    flex: 1,
    minHeight: controls.touchSize,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modeTabActive: {
    backgroundColor: c.action,
  },
  modeTabLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: c.muted,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  modeTabLabelActive: {
    color: isDark ? c.onHeroAction : '#FFFFFF',
    fontFamily: fonts.heading,
  },
  chipScroller: {
    marginBottom: 18,
    marginHorizontal: -4,
  },
  chipScrollerContent: {
    paddingHorizontal: 4,
    gap: 8,
  },
  categoryChip: {
    minHeight: controls.touchSize,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.divider,
  },
  categoryChipActive: {
    backgroundColor: c.mint,
    borderColor: c.action,
  },
  categoryChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: c.muted,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  categoryChipTextActive: {
    color: c.action,
    fontFamily: fonts.heading,
  },
  groupsSection: {
    gap: 20,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeaderTitle: {
    fontFamily: fonts.heading,
    fontSize: 17,
    color: c.text,
    marginLeft: 2,
  },
  cardList: {
    gap: 12,
  },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: c.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.divider,
    gap: 12,
  },
  groupCardPending: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: isDark ? c.surfaceRaised : '#F9F8F5',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: isDark ? c.moonlightBorder : '#E6E0D4',
    gap: 12,
  },
  groupAvatar: {
    width: 56,
    height: 56,
    borderRadius: 14,
  },
  groupDetails: {
    flex: 1,
    gap: 3,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupName: {
    fontFamily: fonts.heading,
    fontSize: 16,
    color: c.text,
    flexShrink: 1,
  },
  unreadBadge: {
    backgroundColor: c.action,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 6,
  },
  unreadText: {
    fontFamily: fonts.heading,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    color: '#FFFFFF',
  },
  groupDesc: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: c.muted,
    lineHeight: 18,
  },
  groupMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  membersCountText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.muted,
  },
  readOnlyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F7E9D3',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  readOnlyPillText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#6B4823',
  },
  pendingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: c.amberSurface,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pendingBadgeText: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.amberText,
  },
  discoverCard: {
    backgroundColor: c.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.divider,
    overflow: 'hidden',
    shadowColor: '#111A2A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  discoverCover: {
    width: '100%',
    height: 96,
  },
  discoverContent: {
    padding: 16,
    gap: 8,
  },
  discoverTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryTagBadge: {
    backgroundColor: c.mint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  categoryTagText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.action,
  },
  discoverTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.text,
  },
  discoverDesc: {
    fontFamily: fonts.body,
    fontSize: 13.5,
    lineHeight: 20,
    color: c.muted,
  },
  discoverFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.divider,
  },
  discoverMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.muted,
    flex: 1,
  },
  joinButton: {
    backgroundColor: c.action,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  joinButtonText: {
    fontFamily: fonts.heading,
    fontSize: 13,
    color: '#FFFFFF',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    backgroundColor: c.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.divider,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.mint,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: fonts.heading,
    fontSize: 18,
    color: c.text,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: c.muted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyActionBtn: {
    backgroundColor: c.action,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  emptyActionBtnText: {
    fontFamily: fonts.heading,
    fontSize: 14,
    color: '#FFFFFF',
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.divider,
    backgroundColor: c.surface,
    gap: 12,
  },
  chatHeaderCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chatHeaderAvatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
  },
  chatHeaderTexts: {
    flex: 1,
  },
  chatHeaderTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.text,
  },
  chatHeaderSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.muted,
  },
  chatHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoCardDrawer: {
    padding: 16,
    backgroundColor: isDark ? c.surfaceRaised : '#FAF8F4',
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
    gap: 8,
  },
  infoCardDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  infoCardDrawerTitle: {
    fontFamily: fonts.heading,
    fontSize: 15,
    color: c.text,
  },
  infoCloseBtn: {
    padding: 4,
  },
  infoCardDrawerBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: c.muted,
  },
  infoMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoMetaLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.text,
  },
  infoMetaValue: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.action,
  },
  chatMessagesContainer: {
    padding: 16,
    gap: 14,
  },
  welcomeSystemBox: {
    alignItems: 'center',
    padding: 14,
    backgroundColor: c.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.divider,
    gap: 4,
    marginBottom: 8,
  },
  welcomeSystemTitle: {
    fontFamily: fonts.heading,
    fontSize: 14,
    color: c.text,
    marginTop: 2,
  },
  welcomeSystemText: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.muted,
    textAlign: 'center',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  messageRowMe: {
    justifyContent: 'flex-end',
  },
  messageRowOther: {
    justifyContent: 'flex-start',
  },
  senderAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.mint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  senderAvatarText: {
    fontFamily: fonts.heading,
    fontSize: 11,
    color: c.action,
  },
  messageBubble: {
    maxWidth: '78%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    gap: 4,
  },
  messageBubbleOther: {
    backgroundColor: c.surface,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: c.divider,
  },
  messageBubbleMe: {
    backgroundColor: c.action,
    borderBottomRightRadius: 4,
  },
  senderHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  senderName: {
    fontFamily: fonts.heading,
    fontSize: 12,
    color: c.text,
  },
  adminBadge: {
    backgroundColor: '#F7E9D3',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  adminBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: '#6B4823',
  },
  animBadge: {
    backgroundColor: c.mint,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  animBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: c.action,
  },
  messageText: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    lineHeight: 21,
    color: c.text,
  },
  messageTextMe: {
    color: '#FFFFFF',
  },
  messageTime: {
    fontFamily: fonts.body,
    fontSize: 10.5,
    color: c.muted,
    alignSelf: 'flex-end',
    marginTop: 2,
  },
  messageTimeMe: {
    color: 'rgba(255,255,255,0.75)',
  },
  messageFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 2,
  },
  pinnedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: isDark ? c.surfaceRaised : c.mint,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.divider,
  },
  pinnedBannerText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: c.text,
  },
  modPendingDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: c.amber,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  modPendingDotText: {
    fontFamily: fonts.bold,
    fontSize: 9.5,
    color: '#3B2900',
  },
  recordingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  cancelRecBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark ? c.surfaceRaised : '#FEE2E2',
  },
  recordingCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 22,
    backgroundColor: isDark ? c.surfaceRaised : '#F4F2EC',
  },
  recordingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#DC2626',
  },
  recordingTimerText: {
    fontFamily: fonts.heading,
    fontSize: 13.5,
    color: c.text,
  },
  modModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(5,9,16,0.55)',
  },
  modModalScrim: {
    ...StyleSheet.absoluteFill,
  },
  modModalSheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 16,
    maxHeight: '80%',
  },
  modModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modModalTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: c.text,
  },
  modSettingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: c.divider,
    marginBottom: 12,
  },
  modSettingTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.text,
  },
  modSettingSub: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.muted,
    marginTop: 2,
  },
  modSectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: c.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  modEmptyText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: c.muted,
    marginBottom: 8,
  },
  modMemberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.divider,
  },
  modMemberName: {
    flex: 1,
    fontFamily: fonts.heading,
    fontSize: 14,
    color: c.text,
  },
  modMemberRole: {
    fontFamily: fonts.body,
    fontSize: 11.5,
    color: c.muted,
  },
  modActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  modActionChipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  chatComposerRoot: {
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.divider,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  quickEmojisRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  emojiChip: {
    backgroundColor: isDark ? c.surfaceRaised : '#F0ECE1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  emojiChipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.text,
  },
  chatInputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatTextInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    backgroundColor: isDark ? c.surfaceRaised : '#F4F2EC',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: c.text,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.action,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F7E9D3',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E8D4B8',
  },
  readOnlyTexts: {
    flex: 1,
  },
  readOnlyTitle: {
    fontFamily: fonts.heading,
    fontSize: 13,
    color: '#6B4823',
  },
  readOnlySubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: '#3F2C18',
    marginTop: 1,
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: c.mint,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  pendingBannerText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.action,
  },
  pressed: {
    opacity: controls.pressedOpacity,
  },
  });
}
