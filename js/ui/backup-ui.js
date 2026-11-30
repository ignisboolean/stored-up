import { exportJSON, backupFilename } from '../core/backup.js';
import { getDoc, updateSettings, today } from './state.js';
import { toast } from './dom.js';

function markBackedUp() {
  updateSettings({ lastBackup: today() });
}

/**
 * Share the backup as a file (iOS share sheet → Save to Files) when the Web
 * Share API supports files; otherwise download it.
 */
export async function exportBackup() {
  const json = exportJSON(getDoc());
  const name = backupFilename(today());
  const candidates = [new File([json], name, { type: 'application/json' }), new File([json], name, { type: 'text/plain' })];
  if (navigator.share && navigator.canShare) {
    const file = candidates.find((f) => {
      try {
        return navigator.canShare({ files: [f] });
      } catch {
        return false;
      }
    });
    if (file) {
      try {
        await navigator.share({ files: [file], title: 'Stored Up backup' });
        markBackedUp();
        toast('Backup shared.');
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        console.warn('Share failed, downloading instead', e);
      }
    }
  }
  const url = URL.createObjectURL(candidates[0]);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  markBackedUp();
  toast('Backup downloaded.');
  return 'downloaded';
}

export async function copyBackup() {
  const json = exportJSON(getDoc());
  try {
    await navigator.clipboard.writeText(json);
    markBackedUp();
    toast('Backup copied. Paste it into Notes or Files to keep it.');
    return true;
  } catch (e) {
    toast('Couldn’t copy to the clipboard here.');
    return false;
  }
}
