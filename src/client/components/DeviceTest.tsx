'use client';
import { useEffect, useRef, useState } from 'react';
import { MIC_STATE_TEXT, TurnRecorder } from '../voice/recorder.ts';

export function DeviceTest() {
  const [message, setMessage] = useState('Record three seconds, then play it back. The sample stays on this device and uses no practice time.');
  const [sample, setSample] = useState('');
  const [busy, setBusy] = useState(false);
  const current = useRef<TurnRecorder | null>(null);
  const url = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clear() {
    if (timer.current) clearTimeout(timer.current);
    current.current?.release();
    current.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = '';
  }
  function cancel() {
    clear();
    setBusy(false);
    setSample('');
    setMessage('Sample cleared. You can repeat the check or start practice.');
  }
  useEffect(() => {
    const hide = () => { if (document.hidden && (current.current || url.current)) cancel(); };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); clear(); };
  }, []);

  async function test() {
    clear();
    setSample('');
    setBusy(true);
    setMessage(MIC_STATE_TEXT.requesting);
    const recorder = new TurnRecorder();
    current.current = recorder;
    const result = await recorder.requestPermission();
    if (current.current !== recorder) { recorder.release(); return; }
    function fail(reason: string) {
      if (current.current !== recorder) return;
      clear();
      setMessage(reason);
      setBusy(false);
    }
    if (result !== 'ready') { fail(MIC_STATE_TEXT[result]); return; }
    try {
      recorder.start();
      setMessage('Recording for three seconds… Say a few words now.');
      timer.current = setTimeout(async () => {
        try {
          const clip = await recorder.stop();
          if (current.current !== recorder) return;
          if (!clip?.blob.size) { fail(MIC_STATE_TEXT.failed); return; }
          url.current = URL.createObjectURL(clip.blob);
          recorder.release();
          current.current = null;
          setSample(url.current);
          setMessage('Press play. If you can’t hear yourself, check your volume and microphone, or type your replies.');
          setBusy(false);
        } catch { fail(MIC_STATE_TEXT.failed); }
      }, 3000);
    } catch { fail(MIC_STATE_TEXT.failed); }
  }

  return (
    <div className="device-test">
      <p className="small" role="status">{message}</p>
      {sample && <audio aria-label="Microphone sample" controls src={sample} onError={() => setMessage('Playback failed. Try another browser or type your replies.')} />}
      <div className="row">
        {!busy && <button className="btn" onClick={test}>{sample ? 'Record again' : 'Test microphone and audio'}</button>}
        {(busy || sample) && <button className="btn" onClick={cancel}>{busy ? 'Cancel test' : 'Clear sample'}</button>}
      </div>
    </div>
  );
}
