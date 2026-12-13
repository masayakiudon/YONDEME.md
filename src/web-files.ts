const fileTypes = [{
  description: 'Yomu documents',
  accept: {
    'text/markdown': ['.md', '.markdown'],
    'text/plain': ['.txt'],
    'application/json': ['.json'],
    'text/csv': ['.csv'],
    'text/tab-separated-values': ['.tsv']
  }
}];

export type FilePickerWindow = Window & {
  showDirectoryPicker?: (options: { mode: 'read'; startIn?: FileSystemHandle }) => Promise<FileSystemDirectoryHandle>;
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types: typeof fileTypes;
  }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: typeof fileTypes;
  }) => Promise<FileSystemFileHandle>;
};

export const webDocumentTypes = fileTypes;

export function decodeUtf8(bytes: BufferSource): string {
  // Retain the BOM and reject invalid UTF-8 rather than silently changing it.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

export async function readUtf8(file: File): Promise<string> {
  return decodeUtf8(await file.arrayBuffer());
}
