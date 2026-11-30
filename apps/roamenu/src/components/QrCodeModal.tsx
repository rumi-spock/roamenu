import QRCode from 'qrcode';
import { useMemo } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { Rect, Svg } from 'react-native-svg';
import { styles } from '../styles';

type Props = { url: string | null; visible: boolean; onClose: () => void };

export function QrCodeModal({ url, visible, onClose }: Props) {
  const matrix = useMemo(() => {
    if (!url) return null;
    try {
      const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
      return { data: Array.from(qr.modules.data), size: qr.modules.size };
    } catch {
      return null;
    }
  }, [url]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.qrCard}>
          <Text style={styles.cardTitle}>Scan to open this menu</Text>
          {matrix ? (
            <Svg width={280} height={280} viewBox={`0 0 ${matrix.size + 8} ${matrix.size + 8}`}>
              <Rect x={0} y={0} width={matrix.size + 8} height={matrix.size + 8} fill="#FFFFFF" />
              {matrix.data.map((isDark, index) =>
                isDark ? (
                  <Rect
                    key={index}
                    x={(index % matrix.size) + 4}
                    y={Math.floor(index / matrix.size) + 4}
                    width={1}
                    height={1}
                    fill="#102A2E"
                  />
                ) : null,
              )}
            </Svg>
          ) : (
            <Text style={styles.error}>Unable to prepare the QR code.</Text>
          )}
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.link}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
