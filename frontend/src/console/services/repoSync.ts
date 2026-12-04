import React from 'react';

// Custom event name for syncing repository list across components
export const REPO_SYNC_EVENT = 'repomind:repo_sync';

export interface RepoSyncDetail {
  activeRepoId?: string;
}

export function notifyRepoSync(activeRepoId?: string) {
  try {
    const event = new CustomEvent<RepoSyncDetail>(REPO_SYNC_EVENT, {
      detail: { activeRepoId },
    });
    window.dispatchEvent(event);
  } catch (e) {
    console.error('Failed to dispatch repo sync event', e);
  }
}
