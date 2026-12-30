import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { CapacitorNfc } from '@capgo/capacitor-nfc';
import type { PluginListenerHandle } from '@capgo/capacitor-nfc';
import { normalizeNfcUid } from '../utils/accessHelpers';
import { unlockScanAudio } from '../utils/scanSound';

interface WebNfcReadingEvent {
  serialNumber: string;
}

interface WebNfcReader {
  scan: () => Promise<void>;
  abort: () => Promise<void>;
  addEventListener: (
    type: 'reading' | 'readingerror',
    listener: (event: WebNfcReadingEvent) => void,
  ) => void;
}

export interface UseNfcScannerOptions {
  debounceSeconds?: number;
  onScan: (uid: string) => void;
}

export function useNfcScanner({
  debounceSeconds = 4,
  onScan,
}: UseNfcScannerOptions) {
  const [active, setActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    'Toca "Activar NFC" para iniciar la lectura.',
  );
  const [error, setError] = useState<string | null>(null);
  const [lastUid, setLastUid] = useState<string | null>(null);

  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const debounceMsRef = useRef(debounceSeconds * 1000);
  debounceMsRef.current = Math.max(1000, debounceSeconds * 1000);

  const lastReadRef = useRef<{ uid: string; at: number } | null>(null);
  const nativeRef = useRef(false);
  const listenerRef = useRef<PluginListenerHandle | null>(null);
  const sessionEndRef = useRef<PluginListenerHandle | null>(null);
  const webReaderRef = useRef<WebNfcReader | null>(null);

  const emitUid = useCallback((rawUid: string) => {
    const uid = normalizeNfcUid(rawUid);
    if (!uid) {
      setError('Se detectó una etiqueta, pero sin UID válido.');
      return;
    }
    const now = Date.now();
    const prev = lastReadRef.current;
    if (prev && prev.uid === uid && now - prev.at < debounceMsRef.current) {
      return;
    }
    lastReadRef.current = { uid, at: now };
    setError(null);
    setLastUid(uid);
    onScanRef.current(uid);
  }, []);

  const stop = useCallback(async () => {
    if (nativeRef.current) {
      nativeRef.current = false;
      setActive(false);
      try {
        await CapacitorNfc.stopScanning();
      } catch {
        // La sesión nativa puede haber terminado ya.
      }
      await listenerRef.current?.remove();
      listenerRef.current = null;
      await sessionEndRef.current?.remove();
      sessionEndRef.current = null;
      setStatusMessage('Lector NFC pausado.');
      return;
    }

    const reader = webReaderRef.current;
    webReaderRef.current = null;
    setActive(false);
    if (!reader) return;
    try {
      await reader.abort();
    } catch {
      // Ignorar si ya estaba detenido.
    }
    setStatusMessage('Lector NFC pausado.');
  }, []);

  const start = useCallback(async () => {
    unlockScanAudio();
    setError(null);

    if (Capacitor.isNativePlatform()) {
      try {
        const { supported } = await CapacitorNfc.isSupported();
        if (!supported) {
          setError('Esta tablet no informa un lector NFC compatible.');
          return;
        }
        await listenerRef.current?.remove();
        await sessionEndRef.current?.remove();

        nativeRef.current = true;
        listenerRef.current = await CapacitorNfc.addListener(
          'nfcEvent',
          (event) => {
            const uid = event.tag?.id
              ?.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase())
              .join('');
            if (uid) {
              emitUid(uid);
            } else {
              setError('Se detectó una etiqueta, pero no llegó su UID.');
            }
          },
        );
        sessionEndRef.current = await CapacitorNfc.addListener(
          'nfcSessionEnd',
          ({ reason }) => {
            nativeRef.current = false;
            setActive(false);
            void listenerRef.current?.remove();
            listenerRef.current = null;
            sessionEndRef.current = null;
            if (reason !== 'userCancelled') {
              setStatusMessage(
                'La sesión NFC finalizó. Toca "Activar NFC" para reanudar.',
              );
            }
          },
        );

        await CapacitorNfc.startScanning({
          invalidateAfterFirstRead: false,
          alertMessage: 'Acerca el tag NFC del uniforme o ERA.',
        });
        setActive(true);
        setStatusMessage('NFC activo. Acerca el tag del uniforme, casco o ERA.');
      } catch (err) {
        nativeRef.current = false;
        await listenerRef.current?.remove();
        listenerRef.current = null;
        await sessionEndRef.current?.remove();
        sessionEndRef.current = null;
        setActive(false);
        setError(
          err instanceof Error
            ? `No se pudo iniciar NFC: ${err.message}`
            : 'No se pudo iniciar el lector NFC nativo.',
        );
      }
      return;
    }

    const NDEFReaderCtor = (
      window as Window & { NDEFReader?: new () => WebNfcReader }
    ).NDEFReader;
    if (!NDEFReaderCtor) {
      setError(
        'NFC no disponible en este navegador. En la tablet Android usa la APK instalada o Chrome con HTTPS.',
      );
      return;
    }

    const reader = new NDEFReaderCtor();
    webReaderRef.current = reader;
    reader.addEventListener('reading', (event) => {
      if (event.serialNumber?.trim()) {
        emitUid(event.serialNumber.trim());
      } else {
        setError('El navegador detectó un tag sin UID legible.');
      }
    });
    reader.addEventListener('readingerror', () => {
      setError('No se pudo leer la etiqueta NFC.');
    });

    try {
      await reader.scan();
      setActive(true);
      setStatusMessage('Web NFC activo. Acerca el tag.');
    } catch (err) {
      webReaderRef.current = null;
      setActive(false);
      setError(
        err instanceof Error
          ? `No se pudo iniciar Web NFC: ${err.message}`
          : 'Revisa permisos y que NFC esté encendido.',
      );
    }
  }, [emitUid]);

  useEffect(() => {
    return () => {
      if (nativeRef.current) {
        void CapacitorNfc.stopScanning().catch(() => undefined);
      }
      void listenerRef.current?.remove();
      void sessionEndRef.current?.remove();
      void webReaderRef.current?.abort().catch(() => undefined);
    };
  }, []);

  return {
    active,
    statusMessage,
    error,
    lastUid,
    start,
    stop,
    toggle: () => (active ? stop() : start()),
    simulateScan: emitUid,
  };
}
