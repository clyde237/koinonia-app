/** @jsxImportSource react */
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CirclePlay,
  Folder,
  FolderPlus,
  ListPlus,
  ListVideo,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import type { BreakfastItem } from '../data/breakfasts';
import {
  addBreakfastToPlaylist,
  createBreakfastPlaylist,
  deleteBreakfastPlaylist,
  estimateSequenceMinutes,
  moveBreakfastQueueItem,
  movePlaylistBreakfast,
  removeBreakfastFromPlaylist,
  removeFromBreakfastQueue,
  renameBreakfastPlaylist,
  resolvePlayableSequenceBreakfasts,
  clearBreakfastQueue,
  addToBreakfastQueue,
  type BreakfastCollectionsState,
  type BreakfastPlaylist,
  type PlaybackSequence,
} from '../lib/breakfast-collections';
import { hasBreakfastVideo } from '../lib/breakfast-api';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { KeyboardAvoidingContainer } from './KeyboardAvoidingContainer';

type UpdateCollections = (updater: (prev: BreakfastCollectionsState) => BreakfastCollectionsState) => void;

type StartSequenceFn = (params: {
  kind: 'queue' | 'playlist';
  itemIds: string[];
  startIndex?: number;
  playlistId?: string;
  playlistName?: string;
}) => void;

export function BreakfastQueueView({
  breakfasts,
  collections,
  onUpdateCollections,
  playbackSequence,
  activeWatchingId,
  onStartSequence,
}: {
  breakfasts: BreakfastItem[];
  collections: BreakfastCollectionsState;
  onUpdateCollections: UpdateCollections;
  playbackSequence: PlaybackSequence | null;
  activeWatchingId?: string;
  onStartSequence: StartSequenceFn;
}) {
  const { isDark, colors: c } = useTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const videoBreakfasts = useMemo(() => breakfasts.filter(hasBreakfastVideo), [breakfasts]);
  const queuedItems = useMemo(
    () => resolvePlayableSequenceBreakfasts(collections.queueIds, videoBreakfasts),
    [collections.queueIds, videoBreakfasts],
  );
  const queuedSet = useMemo(() => new Set(queuedItems.map(i => i.id)), [queuedItems]);
  const addableItems = useMemo(
    () => videoBreakfasts.filter(i => !queuedSet.has(i.id)),
    [videoBreakfasts, queuedSet],
  );
  const totalMinutes = useMemo(() => estimateSequenceMinutes(queuedItems), [queuedItems]);
  const isQueuePlaying = playbackSequence?.kind === 'queue';

  const handleClear = () => {
    if (!queuedItems.length) return;
    Alert.alert(
      'Vider la file d’attente ?',
      'Tous les Breakfasts en attente seront retirés de la liste de lecture.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Vider',
          style: 'destructive',
          onPress: () => onUpdateCollections(prev => clearBreakfastQueue(prev)),
        },
      ],
    );
  };

  return (
    <View style={s.section}>
      <View style={s.summaryCard}>
        <View style={s.summaryHeader}>
          <View style={s.summaryIconBox}>
            <ListVideo size={22} color={c.action} strokeWidth={1.9} />
          </View>
          <View style={s.grow}>
            <Text accessibilityRole="header" style={s.summaryTitle}>File d’attente</Text>
            <Text style={s.summaryMeta}>
              {queuedItems.length === 0
                ? 'Enchaînez plusieurs Breakfasts automatiquement'
                : `${queuedItems.length} Breakfast${queuedItems.length > 1 ? 's' : ''}${totalMinutes > 0 ? ` · ~${totalMinutes} min` : ''}`}
            </Text>
          </View>
        </View>

        <View style={s.summaryActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lancer la file d’attente depuis le début"
            disabled={queuedItems.length === 0}
            onPress={() => onStartSequence({
              kind: 'queue',
              itemIds: queuedItems.map(i => i.id),
              startIndex: 0,
            })}
            style={({ pressed }) => [
              s.primaryBtn,
              queuedItems.length === 0 && s.btnDisabled,
              pressed && queuedItems.length > 0 && s.pressed,
            ]}
          >
            <Play size={16} color={isDark ? c.onHeroAction : '#FFFFFF'} fill={isDark ? c.onHeroAction : '#FFFFFF'} />
            <Text style={s.primaryBtnText}>
              {isQueuePlaying ? 'Relancer la file' : 'Lancer la file'}
            </Text>
          </Pressable>

          {queuedItems.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Vider la file d’attente"
              onPress={handleClear}
              style={({ pressed }) => [s.secondaryBtn, pressed && s.pressed]}
            >
              <Trash2 size={15} color={c.critical} strokeWidth={1.8} />
              <Text style={[s.secondaryBtnText, { color: c.critical }]}>Vider</Text>
            </Pressable>
          )}
        </View>
      </View>

      {queuedItems.length === 0 ? (
        <View style={s.emptyBox}>
          <ListPlus size={28} color={c.action} strokeWidth={1.6} />
          <Text style={s.emptyTitle}>Votre file d’attente est vide</Text>
          <Text style={s.emptyText}>
            Ajoutez ci-dessous ou depuis l’onglet Regarder les Breakfasts que vous souhaitez écouter à la suite.
          </Text>
        </View>
      ) : (
        <View style={s.list}>
          {queuedItems.map((item, idx) => {
            const playingNow = isQueuePlaying && activeWatchingId === item.id;
            return (
              <View key={item.id} style={[s.itemCard, playingNow && s.itemCardActive]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Lire ${item.title} depuis la position ${idx + 1}`}
                  onPress={() => onStartSequence({
                    kind: 'queue',
                    itemIds: queuedItems.map(i => i.id),
                    startIndex: idx,
                  })}
                  style={s.itemMainPress}
                >
                  <View style={[s.indexBadge, playingNow && s.indexBadgeActive]}>
                    <Text style={[s.indexText, playingNow && s.indexTextActive]}>{idx + 1}</Text>
                  </View>
                  <View style={s.grow}>
                    <Text numberOfLines={2} style={s.itemTitle}>{item.title}</Text>
                    <Text numberOfLines={1} style={s.itemMeta}>
                      {playingNow ? 'En lecture · ' : ''}{item.duration || item.date}
                    </Text>
                  </View>
                </Pressable>

                <View style={s.itemActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Monter ${item.title}`}
                    disabled={idx === 0}
                    onPress={() => onUpdateCollections(prev => moveBreakfastQueueItem(prev, item.id, 'up'))}
                    style={[s.smallBtn, idx === 0 && s.btnDisabled]}
                  >
                    <ArrowUp size={15} color={c.muted} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Descendre ${item.title}`}
                    disabled={idx === queuedItems.length - 1}
                    onPress={() => onUpdateCollections(prev => moveBreakfastQueueItem(prev, item.id, 'down'))}
                    style={[s.smallBtn, idx === queuedItems.length - 1 && s.btnDisabled]}
                  >
                    <ArrowDown size={15} color={c.muted} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Retirer ${item.title} de la file`}
                    onPress={() => onUpdateCollections(prev => removeFromBreakfastQueue(prev, item.id))}
                    style={s.smallBtn}
                  >
                    <X size={15} color={c.critical} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {addableItems.length > 0 && (
        <View style={s.addBlock}>
          <Text accessibilityRole="header" style={s.subHeading}>Ajouter à la file</Text>
          {addableItems.map(item => {
            const thumb = item.thumbnailUrl ?? item.coverUrl;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Ajouter ${item.title} à la file d’attente`}
                onPress={() => onUpdateCollections(prev => addToBreakfastQueue(prev, item.id, 'end'))}
                style={({ pressed }) => [s.quickAddRow, pressed && s.pressed]}
              >
                {thumb ? (
                  <Image source={{ uri: thumb }} style={s.quickThumb} resizeMode="cover" />
                ) : (
                  <View style={[s.quickThumb, s.quickThumbFallback]}>
                    <CirclePlay size={18} color={c.action} />
                  </View>
                )}
                <View style={s.grow}>
                  <Text numberOfLines={1} style={s.itemTitle}>{item.title}</Text>
                  <Text numberOfLines={1} style={s.itemMeta}>{item.duration || item.date}</Text>
                </View>
                <View style={s.addPill}>
                  <Plus size={14} color={c.action} strokeWidth={2.3} />
                  <Text style={s.addPillText}>File</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function BreakfastPlaylistsView({
  breakfasts,
  collections,
  onUpdateCollections,
  selectedPlaylistId,
  onSelectPlaylistId,
  playbackSequence,
  activeWatchingId,
  onStartSequence,
}: {
  breakfasts: BreakfastItem[];
  collections: BreakfastCollectionsState;
  onUpdateCollections: UpdateCollections;
  selectedPlaylistId: string | null;
  onSelectPlaylistId: (id: string | null) => void;
  playbackSequence: PlaybackSequence | null;
  activeWatchingId?: string;
  onStartSequence: StartSequenceFn;
}) {
  const { isDark, colors: c } = useTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const videoBreakfasts = useMemo(() => breakfasts.filter(hasBreakfastVideo), [breakfasts]);
  const [editorModal, setEditorModal] = useState<{ mode: 'create' | 'rename'; playlist?: BreakfastPlaylist } | null>(null);
  const [addModalPlaylistId, setAddModalPlaylistId] = useState<string | null>(null);

  const selectedPlaylist = useMemo(
    () => collections.playlists.find(pl => pl.id === selectedPlaylistId) ?? null,
    [collections.playlists, selectedPlaylistId],
  );

  const handleLaunchPlaylist = (pl: BreakfastPlaylist, startIndex = 0) => {
    const playable = resolvePlayableSequenceBreakfasts(pl.itemIds, videoBreakfasts);
    if (!playable.length) {
      Alert.alert(
        'Playlist vide',
        'Ajoutez d’abord au moins un Breakfast vidéo dans ce dossier pour lancer la lecture.',
      );
      return;
    }
    onStartSequence({
      kind: 'playlist',
      playlistId: pl.id,
      playlistName: pl.name,
      itemIds: playable.map(i => i.id),
      startIndex,
    });
  };

  const handleDeletePlaylist = (pl: BreakfastPlaylist) => {
    Alert.alert(
      `Supprimer « ${pl.name} » ?`,
      'Le dossier playlist sera supprimé de votre appareil. Les Breakfasts resteront disponibles dans l’historique.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => {
            onUpdateCollections(prev => deleteBreakfastPlaylist(prev, pl.id));
            if (selectedPlaylistId === pl.id) onSelectPlaylistId(null);
          },
        },
      ],
    );
  };

  if (selectedPlaylist) {
    const items = resolvePlayableSequenceBreakfasts(selectedPlaylist.itemIds, videoBreakfasts);
    const totalMinutes = estimateSequenceMinutes(items);
    const isThisPlaylistPlaying = playbackSequence?.kind === 'playlist' && playbackSequence.playlistId === selectedPlaylist.id;
    const addModalPlaylist = addModalPlaylistId
      ? collections.playlists.find(pl => pl.id === addModalPlaylistId) ?? null
      : null;

    return (
      <View style={s.section}>
        <View style={s.folderHeaderBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retour aux playlists"
            onPress={() => onSelectPlaylistId(null)}
            style={({ pressed }) => [s.backFolderBtn, pressed && s.pressed]}
          >
            <ArrowLeft size={18} color={c.text} />
            <Text style={s.backFolderText}>Dossiers</Text>
          </Pressable>

          <View style={s.itemActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Renommer ${selectedPlaylist.name}`}
              onPress={() => setEditorModal({ mode: 'rename', playlist: selectedPlaylist })}
              style={s.smallBtn}
            >
              <Pencil size={15} color={c.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Supprimer ${selectedPlaylist.name}`}
              onPress={() => handleDeletePlaylist(selectedPlaylist)}
              style={s.smallBtn}
            >
              <Trash2 size={15} color={c.critical} />
            </Pressable>
          </View>
        </View>

        <View style={s.summaryCard}>
          <View style={s.summaryHeader}>
            <View style={s.summaryIconBox}>
              <Folder size={22} color={c.action} strokeWidth={1.9} />
            </View>
            <View style={s.grow}>
              <Text accessibilityRole="header" style={s.summaryTitle}>{selectedPlaylist.name}</Text>
              {!!selectedPlaylist.description && (
                <Text style={s.summaryDesc}>{selectedPlaylist.description}</Text>
              )}
              <Text style={s.summaryMeta}>
                {items.length} Breakfast{items.length > 1 ? 's' : ''}
                {totalMinutes > 0 ? ` · ~${totalMinutes} min` : ''}
              </Text>
            </View>
          </View>

          <View style={s.summaryActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Lire la playlist ${selectedPlaylist.name} du premier au dernier Breakfast`}
              disabled={items.length === 0}
              onPress={() => handleLaunchPlaylist(selectedPlaylist, 0)}
              style={({ pressed }) => [
                s.primaryBtn,
                items.length === 0 && s.btnDisabled,
                pressed && items.length > 0 && s.pressed,
              ]}
            >
              <Play size={16} color={isDark ? c.onHeroAction : '#FFFFFF'} fill={isDark ? c.onHeroAction : '#FFFFFF'} />
              <Text style={s.primaryBtnText}>
                {isThisPlaylistPlaying ? 'Relancer depuis le 1er' : 'Lire la playlist'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ajouter des Breakfasts dans ce dossier"
              onPress={() => setAddModalPlaylistId(selectedPlaylist.id)}
              style={({ pressed }) => [s.secondaryBtn, pressed && s.pressed]}
            >
              <Plus size={15} color={c.action} strokeWidth={2.2} />
              <Text style={s.secondaryBtnText}>Ajouter</Text>
            </Pressable>
          </View>
        </View>

        {items.length === 0 ? (
          <View style={s.emptyBox}>
            <FolderPlus size={28} color={c.action} strokeWidth={1.6} />
            <Text style={s.emptyTitle}>Ce dossier est vide</Text>
            <Text style={s.emptyText}>
              Ajoutez des Breakfasts pour pouvoir lancer la lecture en continu du premier au dernier.
            </Text>
          </View>
        ) : (
          <View style={s.list}>
            {items.map((item, idx) => {
              const playingNow = isThisPlaylistPlaying && activeWatchingId === item.id;
              return (
                <View key={item.id} style={[s.itemCard, playingNow && s.itemCardActive]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Lire ${item.title} dans ${selectedPlaylist.name}`}
                    onPress={() => handleLaunchPlaylist(selectedPlaylist, idx)}
                    style={s.itemMainPress}
                  >
                    <View style={[s.indexBadge, playingNow && s.indexBadgeActive]}>
                      <Text style={[s.indexText, playingNow && s.indexTextActive]}>{idx + 1}</Text>
                    </View>
                    <View style={s.grow}>
                      <Text numberOfLines={2} style={s.itemTitle}>{item.title}</Text>
                      <Text numberOfLines={1} style={s.itemMeta}>
                        {playingNow ? 'En lecture · ' : ''}{item.duration || item.date}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={s.itemActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Monter ${item.title}`}
                      disabled={idx === 0}
                      onPress={() => onUpdateCollections(prev => movePlaylistBreakfast(prev, selectedPlaylist.id, item.id, 'up'))}
                      style={[s.smallBtn, idx === 0 && s.btnDisabled]}
                    >
                      <ArrowUp size={15} color={c.muted} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Descendre ${item.title}`}
                      disabled={idx === items.length - 1}
                      onPress={() => onUpdateCollections(prev => movePlaylistBreakfast(prev, selectedPlaylist.id, item.id, 'down'))}
                      style={[s.smallBtn, idx === items.length - 1 && s.btnDisabled]}
                    >
                      <ArrowDown size={15} color={c.muted} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Retirer ${item.title} de la playlist`}
                      onPress={() => onUpdateCollections(prev => removeBreakfastFromPlaylist(prev, selectedPlaylist.id, item.id))}
                      style={s.smallBtn}
                    >
                      <X size={15} color={c.critical} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <PlaylistEditorModal
          visible={editorModal !== null}
          mode={editorModal?.mode ?? 'create'}
          initialName={editorModal?.playlist?.name ?? ''}
          initialDescription={editorModal?.playlist?.description ?? ''}
          onClose={() => setEditorModal(null)}
          onSubmit={(name, description) => {
            if (editorModal?.mode === 'rename' && editorModal.playlist) {
              onUpdateCollections(prev => renameBreakfastPlaylist(prev, editorModal.playlist!.id, name, description));
            }
            setEditorModal(null);
          }}
        />

        {addModalPlaylist && (
          <PlaylistBulkAddModal
            visible
            playlist={addModalPlaylist}
            videoBreakfasts={videoBreakfasts}
            onClose={() => setAddModalPlaylistId(null)}
            onToggleItem={breakfastId => {
              onUpdateCollections(prev => {
                const exists = prev.playlists.find(p => p.id === addModalPlaylist.id)?.itemIds.includes(breakfastId);
                return exists
                  ? removeBreakfastFromPlaylist(prev, addModalPlaylist.id, breakfastId)
                  : addBreakfastToPlaylist(prev, addModalPlaylist.id, breakfastId);
              });
            }}
          />
        )}
      </View>
    );
  }

  return (
    <View style={s.section}>
      <View style={s.summaryCard}>
        <View style={s.summaryHeader}>
          <View style={s.summaryIconBox}>
            <Folder size={22} color={c.action} strokeWidth={1.9} />
          </View>
          <View style={s.grow}>
            <Text accessibilityRole="header" style={s.summaryTitle}>Mes playlists</Text>
            <Text style={s.summaryMeta}>
              Organisez vos Breakfasts par dossier et lancez une playlist directement du 1er au dernier.
            </Text>
          </View>
        </View>

        <View style={s.summaryActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Créer un nouveau dossier playlist"
            onPress={() => setEditorModal({ mode: 'create' })}
            style={({ pressed }) => [s.primaryBtn, pressed && s.pressed]}
          >
            <FolderPlus size={16} color={isDark ? c.onHeroAction : '#FFFFFF'} />
            <Text style={s.primaryBtnText}>Nouvelle playlist</Text>
          </Pressable>
        </View>
      </View>

      {collections.playlists.length === 0 ? (
        <View style={s.emptyBox}>
          <FolderPlus size={28} color={c.action} strokeWidth={1.6} />
          <Text style={s.emptyTitle}>Aucune playlist créée</Text>
          <Text style={s.emptyText}>
            Créez un dossier thématique (ex. « Prière du matin », « Foi & Paix ») puis ajoutez-y vos Breakfasts préférés.
          </Text>
        </View>
      ) : (
        <View style={s.list}>
          {collections.playlists.map(pl => {
            const items = resolvePlayableSequenceBreakfasts(pl.itemIds, videoBreakfasts);
            const totalMinutes = estimateSequenceMinutes(items);
            const playingThis = playbackSequence?.kind === 'playlist' && playbackSequence.playlistId === pl.id;
            return (
              <View key={pl.id} style={[s.playlistCard, playingThis && s.itemCardActive]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Ouvrir la playlist ${pl.name}`}
                  onPress={() => onSelectPlaylistId(pl.id)}
                  style={s.playlistCardBody}
                >
                  <View style={[s.summaryIconBox, playingThis && { backgroundColor: c.action }]}>
                    <Folder size={20} color={playingThis ? (isDark ? c.onHeroAction : '#FFFFFF') : c.action} />
                  </View>
                  <View style={s.grow}>
                    <Text numberOfLines={1} style={s.itemTitle}>{pl.name}</Text>
                    {!!pl.description && (
                      <Text numberOfLines={1} style={s.itemMeta}>{pl.description}</Text>
                    )}
                    <Text style={s.itemMeta}>
                      {items.length} Breakfast{items.length > 1 ? 's' : ''}
                      {totalMinutes > 0 ? ` · ~${totalMinutes} min` : ''}
                      {playingThis ? ' · En lecture' : ''}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Lire directement la playlist ${pl.name} depuis le premier Breakfast`}
                  onPress={() => handleLaunchPlaylist(pl, 0)}
                  style={({ pressed }) => [
                    s.directPlayBtn,
                    items.length === 0 && s.btnDisabled,
                    pressed && items.length > 0 && s.pressed,
                  ]}
                >
                  <Play size={14} color={isDark ? c.onHeroAction : '#FFFFFF'} fill={isDark ? c.onHeroAction : '#FFFFFF'} />
                  <Text style={s.directPlayText}>Lire</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      <PlaylistEditorModal
        visible={editorModal !== null}
        mode={editorModal?.mode ?? 'create'}
        initialName={editorModal?.playlist?.name ?? ''}
        initialDescription={editorModal?.playlist?.description ?? ''}
        onClose={() => setEditorModal(null)}
        onSubmit={(name, description) => {
          onUpdateCollections(prev => {
            if (editorModal?.mode === 'rename' && editorModal.playlist) {
              return renameBreakfastPlaylist(prev, editorModal.playlist.id, name, description);
            }
            const created = createBreakfastPlaylist(prev, { name, description });
            return created ? created.state : prev;
          });
          setEditorModal(null);
        }}
      />
    </View>
  );
}

export function PlaylistPickerModal({
  breakfast,
  collections,
  onUpdateCollections,
  onClose,
}: {
  breakfast: BreakfastItem | null;
  collections: BreakfastCollectionsState;
  onUpdateCollections: UpdateCollections;
  onClose: () => void;
}) {
  const { isDark, colors: c } = useTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const insets = useSafeAreaInsets();
  const [newName, setNewName] = useState('');

  if (!breakfast) return null;

  const handleCreateAndAdd = () => {
    const clean = newName.trim();
    if (!clean) return;
    onUpdateCollections(prev => {
      const created = createBreakfastPlaylist(prev, {
        name: clean,
        initialIds: [breakfast.id],
      });
      return created ? created.state : prev;
    });
    setNewName('');
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingContainer style={s.modalOverlay}>
        <Pressable accessible={false} onPress={onClose} style={s.scrim} />
        <View accessibilityViewIsModal style={[s.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={s.modalHeader}>
            <View style={s.grow}>
              <Text accessibilityRole="header" style={s.modalTitle}>Ajouter à une playlist</Text>
              <Text numberOfLines={1} style={s.itemMeta}>{breakfast.title}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={onClose} style={s.smallBtn}>
              <X size={20} color={c.muted} />
            </Pressable>
          </View>

          <View style={s.inlineCreateRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Nouveau dossier playlist…"
              placeholderTextColor={c.muted}
              style={s.input}
              maxLength={60}
              returnKeyType="done"
              onSubmitEditing={handleCreateAndAdd}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Créer le dossier et ajouter le Breakfast"
              disabled={!newName.trim()}
              onPress={handleCreateAndAdd}
              style={[s.createInlineBtn, !newName.trim() && s.btnDisabled]}
            >
              <Plus size={18} color={isDark ? c.onHeroAction : '#FFFFFF'} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            {collections.playlists.length === 0 ? (
              <Text style={[s.emptyText, { paddingVertical: 16 }]}>
                Créez un premier dossier ci-dessus pour y classer ce Breakfast.
              </Text>
            ) : (
              collections.playlists.map(pl => {
                const included = pl.itemIds.includes(breakfast.id);
                return (
                  <Pressable
                    key={pl.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: included }}
                    onPress={() => onUpdateCollections(prev =>
                      included
                        ? removeBreakfastFromPlaylist(prev, pl.id, breakfast.id)
                        : addBreakfastToPlaylist(prev, pl.id, breakfast.id),
                    )}
                    style={({ pressed }) => [s.pickerRow, included && s.pickerRowActive, pressed && s.pressed]}
                  >
                    <Folder size={18} color={c.action} />
                    <View style={s.grow}>
                      <Text numberOfLines={1} style={s.itemTitle}>{pl.name}</Text>
                      <Text style={s.itemMeta}>{pl.itemIds.length} Breakfast(s)</Text>
                    </View>
                    <View style={[s.checkBox, included && s.checkBoxActive]}>
                      {included && <Check size={14} color={isDark ? c.onHeroAction : '#FFFFFF'} strokeWidth={2.5} />}
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingContainer>
    </Modal>
  );
}

function PlaylistEditorModal({
  visible,
  mode,
  initialName,
  initialDescription,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  mode: 'create' | 'rename';
  initialName: string;
  initialDescription: string;
  onClose: () => void;
  onSubmit: (name: string, description: string) => void;
}) {
  const { isDark, colors: c } = useTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);

  React.useEffect(() => {
    if (visible) {
      setName(initialName);
      setDescription(initialDescription);
    }
  }, [visible, initialName, initialDescription]);

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingContainer style={s.modalOverlay}>
        <Pressable accessible={false} onPress={onClose} style={s.scrim} />
        <View accessibilityViewIsModal style={[s.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={s.modalHeader}>
            <Text accessibilityRole="header" style={[s.modalTitle, s.grow]}>
              {mode === 'rename' ? 'Modifier la playlist' : 'Nouvelle playlist'}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={onClose} style={s.smallBtn}>
              <X size={20} color={c.muted} />
            </Pressable>
          </View>

          <Text style={s.fieldLabel}>Nom du dossier</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Ex. Prière du matin"
            placeholderTextColor={c.muted}
            style={s.input}
            maxLength={60}
            autoFocus
          />

          <Text style={s.fieldLabel}>Description (facultatif)</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Courte note pour retrouver ce dossier"
            placeholderTextColor={c.muted}
            style={s.input}
            maxLength={140}
          />

          <Pressable
            accessibilityRole="button"
            disabled={!name.trim()}
            onPress={() => onSubmit(name, description)}
            style={({ pressed }) => [s.primaryBtn, !name.trim() && s.btnDisabled, pressed && name.trim() && s.pressed]}
          >
            <Check size={16} color={isDark ? c.onHeroAction : '#FFFFFF'} strokeWidth={2.3} />
            <Text style={s.primaryBtnText}>
              {mode === 'rename' ? 'Enregistrer' : 'Créer le dossier'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingContainer>
    </Modal>
  );
}

function PlaylistBulkAddModal({
  visible,
  playlist,
  videoBreakfasts,
  onClose,
  onToggleItem,
}: {
  visible: boolean;
  playlist: BreakfastPlaylist;
  videoBreakfasts: BreakfastItem[];
  onClose: () => void;
  onToggleItem: (breakfastId: string) => void;
}) {
  const { isDark, colors: c } = useTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const insets = useSafeAreaInsets();
  const selectedIds = useMemo(() => new Set(playlist.itemIds), [playlist.itemIds]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={s.modalOverlay}>
        <Pressable accessible={false} onPress={onClose} style={s.scrim} />
        <View accessibilityViewIsModal style={[s.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={s.modalHeader}>
            <View style={s.grow}>
              <Text accessibilityRole="header" style={s.modalTitle}>Ajouter à « {playlist.name} »</Text>
              <Text style={s.itemMeta}>{playlist.itemIds.length} sélectionné(s)</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Terminer" onPress={onClose} style={s.donePill}>
              <Text style={s.donePillText}>Terminé</Text>
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
            {videoBreakfasts.map(item => {
              const included = selectedIds.has(item.id);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: included }}
                  onPress={() => onToggleItem(item.id)}
                  style={({ pressed }) => [s.pickerRow, included && s.pickerRowActive, pressed && s.pressed]}
                >
                  <View style={s.grow}>
                    <Text numberOfLines={1} style={s.itemTitle}>{item.title}</Text>
                    <Text numberOfLines={1} style={s.itemMeta}>{item.duration || item.date}</Text>
                  </View>
                  <View style={[s.checkBox, included && s.checkBoxActive]}>
                    {included && <Check size={14} color={isDark ? c.onHeroAction : '#FFFFFF'} strokeWidth={2.5} />}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    section: { gap: 14 },
    grow: { flex: 1 },
    summaryCard: {
      padding: 16,
      borderRadius: 20,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
      gap: 14,
    },
    summaryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    summaryIconBox: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: c.mint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    summaryTitle: {
      fontFamily: fonts.bold,
      fontSize: 17,
      lineHeight: 22,
      color: c.text,
    },
    summaryDesc: {
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 17,
      color: c.muted,
      marginTop: 2,
    },
    summaryMeta: {
      fontFamily: fonts.medium,
      fontSize: 12,
      lineHeight: 17,
      color: c.muted,
      marginTop: 2,
    },
    summaryActions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 10,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 46,
      paddingHorizontal: 16,
      borderRadius: 14,
      backgroundColor: c.action,
    },
    primaryBtnText: {
      fontFamily: fonts.heading,
      fontSize: 14,
      color: isDark ? c.onHeroAction : '#FFFFFF',
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 46,
      paddingHorizontal: 14,
      borderRadius: 14,
      backgroundColor: isDark ? c.surfaceRaised : '#F3F0E8',
      borderWidth: 1,
      borderColor: c.divider,
    },
    secondaryBtnText: {
      fontFamily: fonts.heading,
      fontSize: 13,
      color: c.action,
    },
    btnDisabled: { opacity: 0.45 },
    emptyBox: {
      alignItems: 'center',
      padding: 24,
      borderRadius: 18,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
      gap: 8,
    },
    emptyTitle: {
      fontFamily: fonts.heading,
      fontSize: 16,
      color: c.text,
      textAlign: 'center',
    },
    emptyText: {
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 19,
      color: c.muted,
      textAlign: 'center',
    },
    list: { gap: 10 },
    itemCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 10,
      borderRadius: 16,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
    },
    itemCardActive: {
      borderColor: c.action,
      backgroundColor: isDark ? c.surfaceRaised : '#F1FAF7',
    },
    itemMainPress: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 44,
    },
    indexBadge: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: isDark ? c.surfaceRaised : '#EFECE4',
      alignItems: 'center',
      justifyContent: 'center',
    },
    indexBadgeActive: { backgroundColor: c.action },
    indexText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: c.muted,
    },
    indexTextActive: { color: isDark ? c.onHeroAction : '#FFFFFF' },
    itemTitle: {
      fontFamily: fonts.heading,
      fontSize: 14,
      lineHeight: 19,
      color: c.text,
    },
    itemMeta: {
      fontFamily: fonts.medium,
      fontSize: 11,
      lineHeight: 16,
      color: c.muted,
    },
    itemActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    smallBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? c.surfaceRaised : '#F4F1EA',
      alignItems: 'center',
      justifyContent: 'center',
    },
    addBlock: { gap: 8, marginTop: 6 },
    subHeading: {
      fontFamily: fonts.heading,
      fontSize: 15,
      color: c.text,
      marginBottom: 2,
    },
    quickAddRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 10,
      borderRadius: 14,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
    },
    quickThumb: {
      width: 48,
      height: 44,
      borderRadius: 10,
      backgroundColor: '#1B293D',
    },
    quickThumbFallback: {
      backgroundColor: c.mint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: c.mint,
    },
    addPillText: {
      fontFamily: fonts.heading,
      fontSize: 12,
      color: c.action,
    },
    folderHeaderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    backFolderBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 40,
      paddingHorizontal: 10,
      borderRadius: 12,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
    },
    backFolderText: {
      fontFamily: fonts.heading,
      fontSize: 13,
      color: c.text,
    },
    playlistCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 18,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
    },
    playlistCardBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 48,
    },
    directPlayBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 40,
      paddingHorizontal: 14,
      borderRadius: 14,
      backgroundColor: c.action,
    },
    directPlayText: {
      fontFamily: fonts.heading,
      fontSize: 13,
      color: isDark ? c.onHeroAction : '#FFFFFF',
    },
    modalOverlay: { flex: 1, justifyContent: 'flex-end' },
    scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5,9,16,0.65)' },
    modalSheet: {
      backgroundColor: isDark ? c.surfaceRaised : c.canvas,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 20,
      paddingTop: 18,
      gap: 12,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    modalTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: c.text,
    },
    inlineCreateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    input: {
      flexGrow: 1,
      minHeight: 46,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.divider,
      backgroundColor: c.surface,
      paddingHorizontal: 14,
      fontFamily: fonts.body,
      fontSize: 14,
      color: c.text,
    },
    createInlineBtn: {
      width: 46,
      height: 46,
      borderRadius: 14,
      backgroundColor: c.action,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fieldLabel: {
      fontFamily: fonts.heading,
      fontSize: 12,
      color: c.muted,
    },
    pickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 14,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
    },
    pickerRowActive: { borderColor: c.action },
    checkBox: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: c.divider,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkBoxActive: {
      backgroundColor: c.action,
      borderColor: c.action,
    },
    donePill: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 14,
      backgroundColor: c.action,
    },
    donePillText: {
      fontFamily: fonts.heading,
      fontSize: 13,
      color: isDark ? c.onHeroAction : '#FFFFFF',
    },
    pressed: { opacity: controls.pressedOpacity },
  });
}
