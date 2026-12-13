'use client';
import { useState } from 'react';

export function CopyInviteLink({ link }: { link: string }) {
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');

  async function copy() {
    setStatus('copying');
    try {
      await navigator.clipboard.writeText(link);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <>
      <button type="button" className="btn" disabled={status === 'copying'} onClick={copy}>
        {status === 'copying' ? 'Copying…' : 'Copy link'}
      </button>
      <span role="status">
        {status === 'copied' && ' Link copied.'}
        {status === 'failed' && ' Couldn’t copy automatically. Select the link above and copy it manually.'}
      </span>
    </>
  );
}
