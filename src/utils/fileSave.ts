export function canShareFilePayload(fileName: string, mimeType: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    const testFile = new File([''], fileName, { type: mimeType });
    return !navigator.canShare || navigator.canShare({ files: [testFile] });
  } catch {
    return typeof navigator.share === 'function';
  }
}

export async function tryNativeFolderSave(
  data: Blob | string,
  suggestedName: string,
  description: string,
  accept: Record<string, string[]>
): Promise<'saved' | 'cancelled' | 'unsupported'> {
  const pickerWin = window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName?: string;
      types?: Array<{
        description?: string;
        accept: Record<string, string[]>;
      }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (payload: Blob | string) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  if (typeof pickerWin.showSaveFilePicker !== 'function') {
    return 'unsupported';
  }

  try {
    const handle = await pickerWin.showSaveFilePicker({
      suggestedName,
      types: [{ description, accept }],
    });
    const writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
    return 'saved';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export async function saveViaMobileChooser(
  blob: Blob,
  fileName: string,
  mimeType: string,
  title: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  try {
    const file = new File([blob], fileName, { type: mimeType });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      title,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export function downloadToDownloadsFolder(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getDownloadsFolderHint(): string {
  if (typeof navigator === 'undefined') {
    return 'مجلد التنزيلات (Downloads)';
  }
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return 'تطبيق الملفات (Files) ← التنزيلات (Downloads)';
  }
  if (/Android/i.test(ua)) {
    return 'مدير الملفات ← وحدة التخزين الداخلية ← التنزيلات (Downloads)';
  }
  return 'مجلد التنزيلات (Downloads) في جهازك';
}
