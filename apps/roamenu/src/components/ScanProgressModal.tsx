import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Image, Modal, Text, View } from 'react-native';
import { scanStatusMessage } from '../menu-domain';
import { styles } from '../styles';

type Props = {
  visible: boolean;
  title: string;
  messages: readonly string[];
  previewUri: string | null;
  /** A line that stays under the progress messages, for example that a large menu may take longer. */
  note?: string | null;
};

/** Shows the photo being scanned with a moving laser line and progress messages that change every few seconds. */
export function ScanProgressModal({ visible, title, messages, previewUri, note }: Props) {
  const [messageIndex, setMessageIndex] = useState(0);
  const [laserProgress] = useState(() => new Animated.Value(0));
  const laserOffset = useMemo(
    () => laserProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 332] }),
    [laserProgress],
  );

  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => setMessageIndex((index) => index + 1), 5000);
    const laser = Animated.loop(
      Animated.sequence([
        Animated.timing(laserProgress, { toValue: 1, duration: 2600, useNativeDriver: true }),
        Animated.delay(350),
      ]),
    );
    laser.start();
    return () => {
      clearInterval(timer);
      laser.stop();
      laserProgress.setValue(0);
      setMessageIndex(0);
    };
  }, [laserProgress, visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={styles.scanModalOverlay}>
        <View style={styles.scanModalCard}>
          <Text style={styles.scanModalTitle}>{title}</Text>
          <View style={styles.scanImageFrame}>
            {previewUri ? (
              <Image source={{ uri: previewUri }} style={styles.scanPreviewImage} resizeMode="contain" />
            ) : (
              <ActivityIndicator color="#007C83" size="large" />
            )}
            <Animated.View style={[styles.scanLaserGlow, { transform: [{ translateY: laserOffset }] }]} />
            <Animated.View style={[styles.scanLaserLine, { transform: [{ translateY: laserOffset }] }]} />
          </View>
          <Text style={styles.scanModalText}>{scanStatusMessage(messages, messageIndex)}</Text>
          {note ? <Text style={styles.scanModalNote}>{note}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}
