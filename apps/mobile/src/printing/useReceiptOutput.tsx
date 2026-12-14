import { Buffer } from 'buffer';
import * as Sharing from 'expo-sharing';
import { useCallback, useRef, useState, type ComponentRef, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import {
  decodePngToGray, encodeEscPos, PAPER_DOTS, scaleToWidth, type PaperWidth, type ReceiptData,
} from '@sparebook/receipt';
import { ReceiptView } from '../components/ReceiptView';
import { sendToPrinter } from './bluetooth';

interface Target {
  data: ReceiptData;
  paper: PaperWidth;
}

const nextFrames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/**
 * Draws a receipt off screen and turns it into a printed slip or a shareable picture.
 * Put `host` somewhere in the screen's output; it renders nothing visible.
 */
export function useReceiptOutput(): {
  host: ReactElement | null;
  print: (data: ReceiptData, printer: { address: string; paper: PaperWidth }) => Promise<void>;
  share: (data: ReceiptData) => Promise<void>;
} {
  const viewRef = useRef<ComponentRef<typeof View>>(null);
  const [target, setTarget] = useState<Target | null>(null);

  const capture = useCallback(async (next: Target, result: 'base64' | 'tmpfile') => {
    setTarget(next);
    await nextFrames(); // let the receipt render and lay out before taking the picture
    if (!viewRef.current) throw new Error('Receipt view is not ready');
    return captureRef(viewRef, { format: 'png', result, quality: 1 });
  }, []);

  const print = useCallback(
    async (data: ReceiptData, printer: { address: string; paper: PaperWidth }) => {
      const base64 = await capture({ data, paper: printer.paper }, 'base64');
      // The capture is in screen pixels; print dots are 1:1 with layout units, so scale to the paper width.
      const gray = scaleToWidth(decodePngToGray(Uint8Array.from(Buffer.from(base64, 'base64'))), PAPER_DOTS[printer.paper]);
      await sendToPrinter(printer.address, encodeEscPos(gray));
    },
    [capture],
  );

  const share = useCallback(
    async (data: ReceiptData) => {
      const uri = await capture({ data, paper: 58 }, 'tmpfile');
      await Sharing.shareAsync(uri, { mimeType: 'image/png' });
    },
    [capture],
  );

  const host = target ? (
    <View style={styles.offscreen} pointerEvents="none">
      <ReceiptView ref={viewRef} data={target.data} paper={target.paper} />
    </View>
  ) : null;

  return { host, print, share };
}

const styles = StyleSheet.create({
  offscreen: { position: 'absolute', left: -10000, top: 0 },
});
