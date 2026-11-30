import { Platform } from 'react-native';
import type { Directory } from 'expo-file-system';
import type { BreakfastItem } from '../data/breakfasts';
import { downloadBreakfast, type DownloadFormat } from './breakfast-api';

const folderName = 'Koinonia';
const folderKey = 'koinonia-breakfast-download-folder';
const exportsInProgress = new Map<string, Promise<boolean>>();
const galleryAdded = new Set<string>();
let folderUri: string | undefined;
let folderSelection: Promise<Directory | undefined> | undefined;

function documentName(name: string) {
  let path = name;
  try { path = decodeURIComponent(name); } catch { /* Certains fournisseurs renvoient un nom déjà décodé. */ }
  return path.split(/[/:]/).at(-1);
}

async function resolveFolder() {
  const { Directory } = await import('expo-file-system');
  const android = Platform.OS === 'android';
  const preferences = android ? await import('expo-secure-store') : undefined;
  const savedUri = folderUri ?? await preferences?.getItemAsync(folderKey).catch(() => null);
  if (savedUri) {
    const saved = new Directory(savedUri);
    if (saved.exists) return saved;
  }

  const initialUri = android
    ? (await import('expo-file-system/legacy')).StorageAccessFramework.getUriForDirectoryInRoot('Documents')
    : undefined;
  let parent: Directory;
  try {
    parent = await Directory.pickDirectoryAsync(initialUri);
  } catch (error) {
    const details = error as { code?: string; message?: string } | null;
    if (/cancell?ed/i.test(`${details?.code} ${details?.message}`)) return undefined;
    throw error;
  }

  const folder = documentName(parent.name) === folderName ? parent :
    parent.list().find((entry): entry is Directory => entry instanceof Directory && documentName(entry.name) === folderName)
      ?? parent.createDirectory(folderName);
  folderUri = folder.uri;
  await preferences?.setItemAsync(folderKey, folderUri).catch(() => {});
  return folder;
}

function downloadFolder() {
  folderSelection ??= resolveFolder().finally(() => { folderSelection = undefined; });
  return folderSelection;
}

async function copyToGallery(uri: string) {
  const fs = await import('expo-file-system/legacy');
  const receipt = uri + '.gallery-saved';
  if (galleryAdded.has(uri) || (await fs.getInfoAsync(receipt)).exists) return;

  if (Platform.OS === 'android' && Number(Platform.Version) >= 29) {
    const { Asset } = await import('expo-media-library');
    await Asset.create(uri);
  } else {
    const { requestPermissionsAsync, saveToLibraryAsync } = await import('expo-media-library/legacy');
    const permission = await requestPermissionsAsync(true, []);
    if (!permission.granted) throw new Error('Accès à la galerie refusé.');
    await saveToLibraryAsync(uri);
  }

  galleryAdded.add(uri);
  await fs.writeAsStringAsync(receipt, '1').catch(() => {});
}

async function saveToDevice(item: BreakfastItem, format: DownloadFormat) {
  const folder = await downloadFolder().catch(() => {
    throw new Error('Le dossier Koinonia est inaccessible. Choisissez un dossier accessible en écriture.');
  });
  if (!folder) return false;

  const uri = await downloadBreakfast(item, format);
  const { File } = await import('expo-file-system');
  try {
    const source = new File(uri);
    const existing = folder.list().find(entry => entry instanceof File && documentName(entry.name) === source.name);
    if (!(existing instanceof File) || existing.size !== source.size) {
      await source.copy(folder, { overwrite: true });
    }
  } catch {
    folderUri = undefined;
    if (Platform.OS === 'android') {
      const preferences = await import('expo-secure-store');
      await preferences.deleteItemAsync(folderKey).catch(() => {});
    }
    throw new Error('Impossible d’enregistrer le fichier dans Koinonia. Réessayez et choisissez un dossier accessible.');
  }

  if (format === 'video') {
    await copyToGallery(uri).catch(() => {
      throw new Error('Vidéo enregistrée dans Koinonia. Autorisez l’ajout à la galerie dans les réglages du téléphone, puis réessayez.');
    });
  }
  return true;
}

export function saveBreakfastToDevice(item: BreakfastItem, format: DownloadFormat): Promise<boolean> {
  const key = `${item.id}/${format}`;
  const current = exportsInProgress.get(key);
  if (current) return current;
  const task = saveToDevice(item, format).finally(() => exportsInProgress.delete(key));
  exportsInProgress.set(key, task);
  return task;
}
