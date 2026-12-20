export type FsFileHandle = { kind: 'file'; name: string; getFile(): Promise<File> }
export type FsDirectoryHandle = {
  kind: 'directory'
  name: string
  queryPermission(options: { mode: 'read' }): Promise<'granted' | 'prompt' | 'denied'>
  requestPermission(options: { mode: 'read' }): Promise<'granted' | 'prompt' | 'denied'>
  values(): AsyncIterableIterator<FsFileHandle | FsDirectoryHandle>
}
type FolderPicker = (options?: { id?: string; mode?: 'read' }) => Promise<FsDirectoryHandle>

const DB_NAME = 'cap-conformite-folder'
const STORE_NAME = 'handles'
const STORE_KEY = 'onedrive-returns'
const supported = /\.(xlsx|xls|xlsm|csv|url)$/i

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function canPickFolder(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
}

export async function pickFolder(): Promise<FsDirectoryHandle | null> {
  const picker = (window as unknown as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker
  if (!picker) return null
  return picker.call(window, { id: STORE_KEY, mode: 'read' })
}

export async function loadSavedFolder(): Promise<FsDirectoryHandle | null> {
  try {
    const db = await openDb()
    return await new Promise(resolve => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(STORE_KEY)
      request.onsuccess = () => resolve((request.result as FsDirectoryHandle | undefined) ?? null)
      request.onerror = () => resolve(null)
    })
  } catch { return null }
}

export async function saveFolder(handle: FsDirectoryHandle): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).put(handle, STORE_KEY)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
    })
  } catch { /* stockage indisponible : le dossier reste utilisable pour la session en cours */ }
}

export async function clearSavedFolder(): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>(resolve => {
      const transaction = db.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).delete(STORE_KEY)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => resolve()
    })
  } catch { /* rien à oublier */ }
}

export async function collectFolderFiles(directory: FsDirectoryHandle, prefix = ''): Promise<File[]> {
  const files: File[] = []
  for await (const entry of directory.values()) {
    if (entry.name.startsWith('~$') || entry.name.startsWith('.')) continue
    const path = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.kind === 'directory') {
      files.push(...await collectFolderFiles(entry, path))
      continue
    }
    if (!supported.test(entry.name)) continue
    const file = await entry.getFile()
    try { Object.defineProperty(file, 'webkitRelativePath', { value: path, configurable: true }) } catch { /* le nom du fichier suffit */ }
    files.push(file)
  }
  return files
}
