import { Text, TouchableOpacity, View } from 'react-native';
import type { SavedScan } from '../saved-scan';
import { styles } from '../styles';
import type { AppText } from '@roamenu/shared-utils/app-text';

type Props = { text: AppText; recentScan: SavedScan | null; busy: boolean; onScan: () => void; onRestore: () => void };

export function ScanHome({ text, recentScan, busy, onScan, onRestore }: Props) {
  return (
    <>
      <Text style={styles.scanHeading}>{text.intelligentScan}</Text>
      <View style={styles.descriptionTextGroup}>
        <Text style={styles.subtitleLead}>{text.chooseConfidence}</Text>
        <Text style={styles.subtitle}>{text.description}</Text>
      </View>
      <TouchableOpacity style={styles.scanButton} onPress={onScan} disabled={busy}>
        <Text style={styles.scanButtonText}>{text.scanMenu}</Text>
        <Text style={styles.scanButtonHint}>{text.scanHint}</Text>
      </TouchableOpacity>
      {recentScan ? (
        <TouchableOpacity style={styles.resumeCard} onPress={onRestore}>
          <View style={styles.resumeTextGroup}>
            <Text style={styles.resumeTitle}>{text.recent}</Text>
            <Text style={styles.resumeProgress}>
              {recentScan.items.length} {text.scannedItems}
            </Text>
          </View>
          <Text style={styles.resumeArrow}>›</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );
}
