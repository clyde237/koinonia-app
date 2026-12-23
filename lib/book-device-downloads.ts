import { Platform } from 'react-native';
import type { Directory } from 'expo-file-system';
import { bookDownloadApiUrl, canDownloadBook, type MobileBookItem } from './books-api';

const folderKey = 'koinonia-breakfast-download-folder';
const folderName = 'Koinonia';

let folderSelection: Promise<Directory | undefined> | undefined;

function bookLocalFilename(bookId: string): string {
  return `koinonia-book-${encodeURIComponent(bookId)}.pdf`;
}

function safeDevicePdfName(title: string, bookId: string): string {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${clean || bookId}.pdf`;
}

function documentName(uriOrName: string): string {
  return decodeURIComponent(uriOrName.split('/').pop() ?? uriOrName).split(':').pop() ?? '';
}

function downloadFolder(): Promise<Directory | undefined> {
  if (Platform.OS !== 'android') return Promise.resolve(undefined);
  if (folderSelection) return folderSelection;

  folderSelection = (async () => {
    const SecureStore = await import('expo-secure-store');
    const { Directory } = await import('expo-file-system');
    const savedUri = await SecureStore.getItemAsync(folderKey).catch(() => null);
    if (savedUri) {
      try {
        const saved = new Directory(savedUri);
        if (saved.exists && documentName(saved.uri) === folderName) return saved;
      } catch {
        // L'utilisateur a révoqué ou déplacé le dossier.
      }
    }
    const initialUri = Platform.OS === 'android'
      ? (await import('expo-file-system/legacy')).StorageAccessFramework.getUriForDirectoryInRoot('Documents')
      : undefined;
    const parent = await Directory.pickDirectoryAsync(initialUri);
    const folder = documentName(parent.uri) === folderName
      ? parent
      : (parent.list().find((entry): entry is Directory => entry instanceof Directory && documentName(entry.name) === folderName)
        ?? parent.createDirectory(folderName));
    await SecureStore.setItemAsync(folderKey, folder.uri).catch(() => {});
    return folder;
  })().finally(() => {
    folderSelection = undefined;
  });

  return folderSelection;
}

export async function getDownloadedBookUri(bookId: string): Promise<string | undefined> {
  try {
    const fs = await import('expo-file-system/legacy');
    if (!fs.documentDirectory) return undefined;
    const uri = fs.documentDirectory + bookLocalFilename(bookId);
    const info = await fs.getInfoAsync(uri);
    return info.exists && !info.isDirectory && info.size > 0 ? uri : undefined;
  } catch {
    return undefined;
  }
}

export async function downloadBookPdf(book: MobileBookItem): Promise<string> {
  if (!canDownloadBook(book)) {
    throw new Error('Le téléchargement est réservé aux livres gratuits ou déjà achetés.');
  }

  const existing = await getDownloadedBookUri(book.id);
  if (existing) return existing;

  const fs = await import('expo-file-system/legacy');
  if (!fs.documentDirectory) {
    throw new Error('Stockage local indisponible sur cet appareil.');
  }

  let token: string | undefined;
  try {
    const { getAccessToken } = await import('./auth-client');
    token = (await getAccessToken()) || undefined;
  } catch {
    token = undefined;
  }

  const targetUri = fs.documentDirectory + bookLocalFilename(book.id);
  const url = bookDownloadApiUrl(book.id);
  const res = await fs.downloadAsync(
    url,
    targetUri,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  );
  if (res.status === 403) {
    await fs.deleteAsync(targetUri, { idempotent: true }).catch(() => {});
    throw new Error('Paiement requis pour télécharger ce livre.');
  }
  if (res.status < 200 || res.status >= 300) {
    await fs.deleteAsync(targetUri, { idempotent: true }).catch(() => {});
    throw new Error('Téléchargement du PDF impossible.');
  }
  const info = await fs.getInfoAsync(targetUri);
  if (!info.exists || info.size <= 0) {
    await fs.deleteAsync(targetUri, { idempotent: true }).catch(() => {});
    throw new Error('Le fichier PDF téléchargé est vide.');
  }
  return targetUri;
}

export async function saveBookToDevice(
  book: MobileBookItem,
): Promise<{ localUri: string; exportedToFolder: boolean }> {
  const folder = await downloadFolder().catch(() => {
    throw new Error('Accès au dossier Koinonia annulé.');
  });
  const localUri = await downloadBookPdf(book);
  if (!folder) {
    return { localUri, exportedToFolder: false };
  }

  const { File } = await import('expo-file-system');
  const source = new File(localUri);
  const desiredName = safeDevicePdfName(book.title, book.id);
  const existing = folder
    .list()
    .find((entry) => entry instanceof File && documentName(entry.name) === desiredName);
  if (!(existing instanceof File) || existing.size !== source.size) {
    if (existing instanceof File) existing.delete();
    const target = folder.createFile(desiredName, 'application/pdf');
    target.write(await source.bytes());
  }
  return { localUri, exportedToFolder: true };
}
