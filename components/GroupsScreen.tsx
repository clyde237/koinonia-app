/** @jsxImportSource react */
import React, { useState, useMemo, useRef, useEffect, type ComponentRef, type Dispatch, type SetStateAction } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Bell,
  BellOff,
  ChevronRight,
  Clock3,
  HeartHandshake,
  Info,
  Lock,
  LogOut,
  Send,
  Shield,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import { AppHeader } from './AppHeader';
import { KeyboardAvoidingContainer } from './KeyboardAvoidingContainer';
import { SearchBar } from './SearchBar';
import { FiligraneWatermark } from './FiligraneWatermark';
import { useKeyboardVisible } from '../lib/keyboard';
import {
  CommunityApiError,
  fetchCommunityMessages,
  leaveOrCancelCommunity,
  loadCommunities,
  requestJoinCommunity,
  resolveCommunityPalette,
  sendCommunityMessage,
  toggleCommunityNotifications,
  type CommunityItem,
  type CommunityMessageItem,
} from '../lib/communities-api';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';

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
}: Props) {
  const { isDark, colors: c } = useTheme();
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
  const chatScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (parentCommunities !== undefined) return;
    const controller = new AbortController();
    void loadCommunities(controller.signal).then(rows => {
      if (!controller.signal.aborted) setLocalCommunities(rows);
    });
    return () => controller.abort();
  }, [parentCommunities]);

  // Charge et rafraîchit la conversation active toutes les 5 secondes tant que l'écran est ouvert.
  useEffect(() => {
    if (!selectedGroup || selectedGroup.myStatus !== 'member') {
      setMessages([]);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setMessagesLoading(true);

    const fetchMsgs = (initial = false) => {
      void fetchCommunityMessages(selectedGroup.id, controller.signal)
        .then(rows => {
          if (!active) return;
          setMessages(rows);
          if (initial && selectedGroup.unreadCount > 0) {
            updateCommunities(prev =>
              prev.map(g => (g.id === selectedGroup.id ? { ...g, unreadCount: 0 } : g)),
            );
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
    const timer = setInterval(() => fetchMsgs(false), 5000);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
    };
  }, [selectedGroup?.id, selectedGroup?.myStatus]);

  useEffect(() => {
    onDetailOpenChange?.(selectedGroup !== null);
  }, [selectedGroup, onDetailOpenChange]);

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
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
  }, [selectedGroup, showInfoModal, searchQuery, onBack]);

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
    setSending(true);
    try {
      const created = await sendCommunityMessage(selectedGroup.id, text);
      setMessages(prev => [...prev, created]);
      setInputText('');
      setTimeout(() => {
        chatScrollRef.current?.scrollToEnd({ animated: true });
      }, 80);
    } catch (err) {
      Alert.alert('Envoi impossible', err instanceof Error ? err.message : 'Veuillez réessayer.');
    } finally {
      setSending(false);
    }
  };

  const renderBadgeIcon = (group: CommunityItem, size: number, containerStyle: object) => (
    <CommunityVisual group={group} isDark={isDark} iconSize={size} style={containerStyle} />
  );

  // --- VUE DE CONVERSATION ---
  if (selectedGroup) {
    const isMember = selectedGroup.myStatus === 'member';
    const canWrite = isMember && (!selectedGroup.readOnly || selectedGroup.myRole === 'moderator');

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
                  {selectedGroup.membersCount} membre(s) {selectedGroup.readOnly ? '· Lecture seule' : ''}
                </Text>
              </View>
            </Pressable>

            <View style={s.chatHeaderActions}>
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

                    <View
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

                      <Text style={[s.messageText, msg.isMe && s.messageTextMe]}>
                        {msg.body}
                      </Text>

                      <Text style={[s.messageTime, msg.isMe && s.messageTimeMe]}>
                        {msg.timeLabel}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>

            {isMember && !canWrite ? (
              <View style={[s.readOnlyBanner, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                <Lock size={18} color="#6B4823" />
                <View style={s.readOnlyTexts}>
                  <Text style={s.readOnlyTitle}>Mode lecture seule</Text>
                  <Text style={s.readOnlySubtitle}>
                    Seuls les responsables et animateurs peuvent publier dans cette communauté.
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

                <View style={s.chatInputBar}>
                  <TextInput
                    value={inputText}
                    onChangeText={setInputText}
                    placeholder="Écrire un message ou un sujet de prière…"
                    placeholderTextColor={c.muted}
                    style={s.chatTextInput}
                    multiline
                    editable={!sending}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Envoyer le message"
                    disabled={!inputText.trim() || sending}
                    onPress={handleSendMessage}
                    style={({ pressed }) => [
                      s.sendBtn,
                      (!inputText.trim() || sending) && s.sendBtnDisabled,
                      pressed && s.pressed,
                    ]}
                  >
                    <Send size={18} color="#FFFFFF" strokeWidth={2} />
                  </Pressable>
                </View>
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
            title="Communautés"
            subtitle="Prière fraternelle et partage"
            onBack={onBack}
            backAccessibilityLabel="Retour à l’accueil"
            onOpenNotifications={onOpenNotifications}
            unreadNotifCount={unreadNotifCount}
          />

          <View style={s.searchContainer}>
            <SearchBar
              value={searchQuery}
              onChangeText={setSearchQuery}
              onClear={() => setSearchQuery('')}
              placeholder="Rechercher une communauté, un thème…"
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
                Mes groupes ({myActiveGroups.length + myPendingGroups.length})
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
                Découvrir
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
                        accessibilityLabel={`Ouvrir le groupe ${group.name}`}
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
                                <Text style={s.unreadText}>{group.unreadCount}</Text>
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
